import type { NextFunction, Request, Response } from 'express';
import { config } from '../config.js';
import { db, now, type Row } from '../db/database.js';
import { randomToken, sha256 } from '../domain/crypto.js';

/* ------------------------------------------------------------------ errors */

export class HttpError extends Error {
    constructor(
        readonly status: number,
        message: string,
    ) {
        super(message);
    }
}

export const abort = (status: number, message = defaultMessage(status)): never => {
    throw new HttpError(status, message);
};

export function defaultMessage(status: number): string {
    return (
        {
            401: 'Unauthenticated.',
            403: 'This action is unauthorized.',
            404: 'Not found.',
            405: 'Method not allowed.',
            413: 'The upload is too large.',
            419: 'Page expired. Refresh the page and try again.',
            422: 'The given data was invalid.',
            429: 'Too many attempts. Please wait a minute and try again.',
        }[status] ?? 'Server error.'
    );
}

/* ------------------------------------------------------------------ request context */

export interface Context {
    user: Row | null;
    company: Row | null;
    session: Session | null;
    token: Row | null;
}

declare module 'express-serve-static-core' {
    interface Request {
        ctx: Context;
    }
}

export const isApi = (req: Request) => req.originalUrl.startsWith('/api/');
export const wantsJson = (req: Request) => isApi(req) || (!req.get('X-Inertia') && (req.get('Accept') ?? '').includes('application/json'));

/* ------------------------------------------------------------------ sessions */

const COOKIE = 'propertylink_session';

interface SessionData {
    userId?: number | null;
    csrf: string;
    flashNew: Record<string, unknown>;
    flashOld: Record<string, unknown>;
    [key: string]: unknown;
}

/** Database-backed session with Laravel-style flash data (available on the next request only). */
export class Session {
    constructor(
        public id: string,
        public data: SessionData,
    ) {}

    get<T = unknown>(key: string): T | undefined {
        return this.data[key] as T | undefined;
    }

    put(key: string, value: unknown): void {
        this.data[key] = value;
    }

    forget(key: string): void {
        delete this.data[key];
    }

    flash(key: string, value: unknown): void {
        this.data.flashNew[key] = value;
    }

    flashed<T = unknown>(key: string): T | undefined {
        return (this.data.flashNew[key] ?? this.data.flashOld[key]) as T | undefined;
    }

    get csrf(): string {
        return this.data.csrf;
    }

    /** New id and CSRF token (on login and logout), keeping flash data. */
    regenerate(clear = false): void {
        db().run('DELETE FROM sessions WHERE id = ?', [this.id]);
        this.id = randomToken(30);
        if (clear) this.data = { csrf: randomToken(30), flashNew: this.data.flashNew, flashOld: {} };
        else this.data.csrf = randomToken(30);
    }

    save(): void {
        db().run(
            'INSERT INTO sessions (id, user_id, payload, last_activity) VALUES (?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET user_id = excluded.user_id, payload = excluded.payload, last_activity = excluded.last_activity',
            [this.id, this.data.userId ?? null, JSON.stringify({ ...this.data, flashOld: {} }), Math.floor(Date.now() / 1000)],
        );
    }
}

function parseCookies(header: string | undefined): Record<string, string> {
    const cookies: Record<string, string> = {};
    for (const part of (header ?? '').split(';')) {
        const index = part.indexOf('=');
        if (index > 0) cookies[part.slice(0, index).trim()] = decodeURIComponent(part.slice(index + 1).trim());
    }
    return cookies;
}

function cookieOptions(req: Request) {
    return { path: '/', sameSite: 'lax' as const, secure: req.secure, maxAge: config.sessionLifetimeMinutes * 60_000 };
}

/** Load (or start) the session and save it just before the response headers are written. */
export function sessions(req: Request, res: Response, next: NextFunction): void {
    const cookies = parseCookies(req.get('cookie'));
    const lifetime = config.sessionLifetimeMinutes * 60;
    const row = cookies[COOKIE]
        ? db().get('SELECT * FROM sessions WHERE id = ? AND last_activity > ?', [cookies[COOKIE], Math.floor(Date.now() / 1000) - lifetime])
        : undefined;
    let session: Session;
    if (row) {
        const data = JSON.parse(row.payload) as SessionData;
        session = new Session(row.id, { ...data, flashOld: data.flashNew ?? {}, flashNew: {} });
    } else {
        session = new Session(randomToken(30), { csrf: randomToken(30), flashNew: {}, flashOld: {} });
    }
    req.ctx.session = session;

    const writeHead = res.writeHead;
    let saved = false;
    res.writeHead = function (this: Response, ...args: unknown[]) {
        if (!saved) {
            saved = true;
            session.save();
            const options = cookieOptions(req);
            const serialise = (name: string, value: string, httpOnly: boolean) =>
                `${name}=${encodeURIComponent(value)}; Path=/; Max-Age=${options.maxAge / 1000}; SameSite=Lax${httpOnly ? '; HttpOnly' : ''}${options.secure ? '; Secure' : ''}`;
            const existing = this.getHeader('Set-Cookie');
            const list = Array.isArray(existing) ? existing : existing ? [String(existing)] : [];
            this.setHeader('Set-Cookie', [...list, serialise(COOKIE, session.id, true), serialise('XSRF-TOKEN', session.csrf, false)]);
        }
        return (writeHead as (...a: unknown[]) => Response).apply(this, args);
    } as typeof res.writeHead;

    // Occasionally prune expired sessions.
    if (Math.random() < 0.02) db().run('DELETE FROM sessions WHERE last_activity <= ?', [Math.floor(Date.now() / 1000) - lifetime]);
    next();
}

/** Mutating browser requests must echo the XSRF-TOKEN cookie in the X-XSRF-TOKEN header (Inertia's axios does this). */
export function verifyCsrf(req: Request, _res: Response, next: NextFunction): void {
    if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
    const token = req.get('X-XSRF-TOKEN') ?? req.get('X-CSRF-TOKEN') ?? (typeof req.body?._token === 'string' ? req.body._token : undefined);
    if (!token || token !== req.ctx.session?.csrf) throw new HttpError(419, defaultMessage(419));
    next();
}

/* ------------------------------------------------------------------ authentication */

export function loadSessionUser(req: Request, _res: Response, next: NextFunction): void {
    const id = req.ctx.session?.get<number>('userId');
    req.ctx.user = id ? (db().get('SELECT * FROM users WHERE id = ?', [id]) ?? null) : null;
    next();
}

/** Bearer personal access tokens: "<id>|<secret>", stored as a SHA-256 hash. */
export function loadTokenUser(req: Request, _res: Response, next: NextFunction): void {
    const header = req.get('Authorization') ?? '';
    const match = header.match(/^Bearer\s+(\d+)\|(.+)$/i);
    if (match) {
        const token = db().get('SELECT * FROM personal_access_tokens WHERE id = ? AND token = ?', [Number(match[1]), sha256(match[2])]);
        if (token) {
            db().run('UPDATE personal_access_tokens SET last_used_at = ? WHERE id = ?', [now(), token.id]);
            req.ctx.token = token;
            req.ctx.user = db().get('SELECT * FROM users WHERE id = ?', [token.user_id]) ?? null;
        }
    }
    next();
}

export function createToken(userId: number, name: string): { token: Row; plainText: string } {
    const secret = randomToken(30);
    const id = db().insert('personal_access_tokens', { user_id: userId, name, token: sha256(secret), created_at: now(), updated_at: now() });
    return { token: db().get('SELECT * FROM personal_access_tokens WHERE id = ?', [id])!, plainText: `${id}|${secret}` };
}

export function requireAuth(req: Request, res: Response, next: NextFunction): void {
    if (req.ctx.user) return next();
    if (wantsJson(req)) throw new HttpError(401, defaultMessage(401));
    req.ctx.session?.put('intended', req.originalUrl);
    res.redirect(303, '/login');
}

export function requireGuest(req: Request, res: Response, next: NextFunction): void {
    if (!req.ctx.user) return next();
    res.redirect(303, '/dashboard');
}

/* ------------------------------------------------------------------ permissions */

export const isPlatformAdmin = (user: Row | null) => !!user?.is_platform_admin;
export const isCompanyAdmin = (user: Row | null) => user?.role === 'admin';
export const canManageConnections = (user: Row | null) => isPlatformAdmin(user) || isCompanyAdmin(user);
export const canManageCompanies = isPlatformAdmin;
export const canViewCompany = (user: Row | null, company: Row) => isPlatformAdmin(user) || user?.company_id === company.id;
export const canUpdateCompany = (user: Row | null, company: Row) =>
    isPlatformAdmin(user) || (user?.company_id === company.id && isCompanyAdmin(user));

export function authorize(allowed: boolean): void {
    if (!allowed) throw new HttpError(403, defaultMessage(403));
}

/* ------------------------------------------------------------------ tenancy */

export const ACTING_COMPANY_KEY = 'acting_company_id';

/**
 * Resolve the company the authenticated user is acting for. Company users always act
 * for their own company. Platform administrators choose one: in the browser it is held
 * in the session (company switcher); over the API it is sent in the X-Company-Id header.
 */
export function resolveTenant(req: Request, _res: Response, next: NextFunction): void {
    const user = req.ctx.user;
    if (!user) return next();
    let company: Row | undefined;
    if (isPlatformAdmin(user)) {
        const header = req.get('X-Company-Id');
        if (isApi(req)) {
            if (header) {
                company = db().get('SELECT * FROM companies WHERE public_id = ?', [header]);
                if (!company) throw new HttpError(404, 'The company in the X-Company-Id header was not found.');
            }
        } else {
            const acting = req.ctx.session?.get<number>(ACTING_COMPANY_KEY);
            company =
                (acting ? db().get('SELECT * FROM companies WHERE id = ?', [acting]) : undefined) ??
                (user.company_id ? db().get('SELECT * FROM companies WHERE id = ?', [user.company_id]) : undefined) ??
                db().get('SELECT * FROM companies WHERE is_active = 1 ORDER BY name LIMIT 1');
        }
    } else {
        company = user.company_id ? db().get('SELECT * FROM companies WHERE id = ?', [user.company_id]) : undefined;
        if (!company) throw new HttpError(403, 'Your account is not associated with a company.');
        if (!company.is_active) throw new HttpError(403, 'Your company account is inactive.');
    }
    req.ctx.company = company ?? null;
    next();
}

/** Routes below this need a company to act for. */
export function requireCompany(req: Request, res: Response, next: NextFunction): void {
    if (req.ctx.company) return next();
    if (wantsJson(req)) throw new HttpError(422, 'Select a company by sending the X-Company-Id header.');
    req.ctx.session?.flash('error', 'Create or select a company first.');
    res.redirect(303, '/companies');
}

/** The current company (routes behind requireCompany). */
export const company = (req: Request): Row => req.ctx.company ?? abort(422, 'No company selected.');

/** Load a tenant-owned record by public id, scoped to the current company: anything else is a 404. */
export function findInCompany(table: string, publicId: string, req: Request): Row {
    const row = db().get(`SELECT * FROM ${table} WHERE public_id = ? AND company_id = ?`, [publicId, company(req).id]);
    return row ?? abort(404);
}

/* ------------------------------------------------------------------ rate limiting */

const hits = new Map<string, { count: number; reset: number }>();

/** Fixed-window in-memory rate limiter. Returns false when the limit is exceeded. */
export function attempt(key: string, max: number, windowSeconds = 60): boolean {
    const nowMs = Date.now();
    const entry = hits.get(key);
    if (!entry || entry.reset <= nowMs) {
        hits.set(key, { count: 1, reset: nowMs + windowSeconds * 1000 });
        return true;
    }
    entry.count++;
    return entry.count <= max;
}

export function tooManyAttempts(key: string, max: number): boolean {
    const entry = hits.get(key);
    return !!entry && entry.reset > Date.now() && entry.count >= max;
}

export function clearAttempts(key: string): void {
    hits.delete(key);
}

export function throttle(max: number, keyFor: (req: Request) => string) {
    return (req: Request, _res: Response, next: NextFunction) => {
        if (!attempt(`throttle:${keyFor(req)}`, max)) throw new HttpError(429, defaultMessage(429));
        next();
    };
}

export function resetRateLimits(): void {
    hits.clear();
}
