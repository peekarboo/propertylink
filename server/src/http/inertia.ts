import type { Request, Response } from 'express';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { config } from '../config.js';
import { db, iso } from '../db/database.js';
import { providerLabel } from '../domain/enums.js';
import { activeConnection } from '../services/records.js';
import { canManageConnections, isPlatformAdmin } from './core.js';
import { ziggy } from './routes.js';

/**
 * A server-side adapter for the Inertia protocol (https://inertiajs.com/the-protocol):
 * the first visit gets an HTML page with the page object embedded; later visits
 * (X-Inertia header) get the page object as JSON. Props may be functions, which are
 * only evaluated when included (partial reloads ask for a subset with X-Inertia-Partial-Data).
 */
type Prop = unknown | (() => unknown | Promise<unknown>);
export type Props = Record<string, Prop>;

const ENTRY = 'resources/js/app.ts';

interface Manifest {
    [key: string]: { file: string; css?: string[]; imports?: string[] };
}

let manifestCache: { mtime: number; manifest: Manifest } | null = null;

function manifest(): Manifest | null {
    const file = path.join(config.publicDir, 'build', 'manifest.json');
    if (!existsSync(file)) return null;
    const mtime = statSync(file).mtimeMs;
    if (!manifestCache || manifestCache.mtime !== mtime) manifestCache = { mtime, manifest: JSON.parse(readFileSync(file, 'utf8')) };
    return manifestCache.manifest;
}

/** The asset version: a hash of the Vite manifest, so a new build makes open pages reload. */
export function assetVersion(): string {
    const m = manifest();
    return m ? createHash('md5').update(JSON.stringify(m)).digest('hex') : 'dev';
}

/** Script and style tags: the Vite dev server when it is running (public/hot), otherwise the built manifest. */
function assetTags(): string {
    const hot = path.join(config.publicDir, 'hot');
    if (existsSync(hot)) {
        const origin = readFileSync(hot, 'utf8').trim();
        return `<script type="module" src="${origin}/@vite/client"></script>\n<script type="module" src="${origin}/${ENTRY}"></script>`;
    }
    const m = manifest();
    const chunk = m?.[ENTRY];
    if (!m || !chunk) {
        return '<script>document.addEventListener("DOMContentLoaded",()=>{document.body.innerHTML="<p style=\\"font-family:sans-serif;padding:2rem\\">The front end has not been built. Run <code>npm run build</code> (or <code>npm run dev</code>) and reload.</p>"})</script>';
    }
    const css = new Set<string>(chunk.css ?? []);
    for (const name of chunk.imports ?? []) for (const file of m[name]?.css ?? []) css.add(file);
    return [
        ...[...css].map((file) => `<link rel="stylesheet" href="/build/${file}">`),
        `<script type="module" src="/build/${chunk.file}"></script>`,
    ].join('\n');
}

const escapeHtml = (value: string) => value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Props every page receives. */
function shared(req: Request): Props {
    const { user, company, session } = req.ctx;
    const errorBag = req.get('X-Inertia-Error-Bag');
    const errors = session?.flashed<Record<string, string>>('errors') ?? {};
    return {
        name: config.name,
        errors: errorBag && Object.keys(errors).length ? { [errorBag]: errors } : errors,
        auth: {
            user: user
                ? {
                      id: user.id,
                      name: user.name,
                      email: user.email,
                      email_verified_at: user.created_at ? iso(user.created_at) : null,
                      role: user.role,
                      is_platform_admin: isPlatformAdmin(user),
                      can_manage_connections: canManageConnections(user),
                      created_at: iso(user.created_at),
                      updated_at: iso(user.updated_at),
                  }
                : null,
        },
        currentCompany: company
            ? () => {
                  const connection = activeConnection(company.id);
                  return {
                      id: company.public_id,
                      name: company.name,
                      active_connection: connection
                          ? {
                                id: connection.public_id,
                                name: connection.name,
                                provider: connection.provider,
                                provider_label: providerLabel(connection.provider),
                            }
                          : null,
                  };
              }
            : null,
        switchableCompanies: () =>
            isPlatformAdmin(user) ? db().all<{ id: string; name: string }>('SELECT public_id AS id, name FROM companies ORDER BY name') : [],
        flash: {
            success: () => session?.flashed('success') ?? null,
            error: () => session?.flashed('error') ?? null,
        },
    };
}

async function resolve(value: unknown): Promise<unknown> {
    let resolved = typeof value === 'function' ? await (value as () => unknown)() : await value;
    if (resolved && typeof resolved === 'object' && !Array.isArray(resolved) && Object.getPrototypeOf(resolved) === Object.prototype) {
        const entries = await Promise.all(Object.entries(resolved).map(async ([k, v]) => [k, await resolve(v)] as const));
        resolved = Object.fromEntries(entries);
    }
    return resolved;
}

export async function render(req: Request, res: Response, component: string, props: Props = {}): Promise<void> {
    const all: Props = { ...shared(req), ...props };
    const partialComponent = req.get('X-Inertia-Partial-Component');
    const only = partialComponent === component ? (req.get('X-Inertia-Partial-Data') ?? '').split(',').filter(Boolean) : [];
    const except = partialComponent === component ? (req.get('X-Inertia-Partial-Except') ?? '').split(',').filter(Boolean) : [];
    const keys = Object.keys(all).filter((key) => (only.length === 0 || only.includes(key) || key === 'errors') && !except.includes(key));
    const resolved = Object.fromEntries(await Promise.all(keys.map(async (key) => [key, await resolve(all[key])] as const)));

    const page = { component, props: resolved, url: req.originalUrl, version: assetVersion(), clearHistory: false, encryptHistory: false };
    res.set('Vary', 'X-Inertia');

    if (req.get('X-Inertia')) {
        res.set('X-Inertia', 'true').json(page);
        return;
    }
    res.type('html').send(`<!DOCTYPE html>
<html lang="en">
    <head>
        <meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1">
        <title inertia>${escapeHtml(config.name)}</title>
        <link rel="icon" href="/favicon.ico" sizes="any">
        <script>window.Ziggy = ${JSON.stringify(ziggy(req)).replace(/</g, '\\u003c')};</script>
        ${assetTags()}
    </head>
    <body class="font-sans antialiased">
        <div id="app" data-page="${escapeHtml(JSON.stringify(page))}"></div>
    </body>
</html>`);
}

/** Redirect after a form submission. 303 makes the browser follow with GET for PUT/PATCH/DELETE. */
export function redirect(res: Response, to: string): void {
    res.redirect(303, to);
}

/** Back to the page the request came from (the Referer), or a fallback. */
export function back(req: Request, res: Response, fallback = '/dashboard'): void {
    const referer = req.get('Referer');
    let target = fallback;
    if (referer) {
        try {
            // Only the path is used, so a foreign Referer can never redirect off this site.
            const url = new URL(referer);
            if (url.pathname.startsWith('/') && !url.pathname.startsWith('//')) target = url.pathname + url.search;
        } catch {
            // Ignore an invalid Referer.
        }
    }
    res.redirect(303, target);
}

/** Inertia asks for a full reload when the client's asset version is stale. */
export function versionCheck(req: Request, res: Response, next: () => void): void {
    const version = req.get('X-Inertia-Version');
    if (req.method === 'GET' && req.get('X-Inertia') && version && version !== assetVersion()) {
        res.status(409).set('X-Inertia-Location', req.originalUrl).end();
        return;
    }
    next();
}
