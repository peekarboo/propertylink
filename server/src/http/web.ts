import type { Request, Response } from 'express';
import multer from 'multer';
import path from 'node:path';
import { config } from '../config.js';
import { describeProviders } from '../crm/registry.js';
import { sampleCatalogue, samplePath } from '../crm/synthetic/samples.js';
import { db, now, type Row } from '../db/database.js';
import { hashPassword, randomToken, sha256, verifyPassword } from '../domain/crypto.js';
import { allOptions, providerLabel, USER_ROLES, type ActivityType, type UserRole } from '../domain/enums.js';
import { slugify, ulid } from '../domain/ids.js';
import { manual, recordActivity } from '../services/activity.js';
import { addressSearch, createAddress, singleLine, updateAddress } from '../services/addresses.js';
import { testConnection } from '../services/connections.js';
import { dashboardSummary, recentActivity, recentImports } from '../services/dashboard.js';
import { importFromApi, importFromFile } from '../services/imports/starter.js';
import {
    activateConnection,
    createConnection,
    createOwner,
    createOwnership,
    deactivateConnection,
    saveProperty,
    updateConnection,
    updateOwner,
    updateOwnership,
} from '../services/records.js';
import {
    abort,
    ACTING_COMPANY_KEY,
    attempt,
    authorize,
    canManageCompanies,
    canManageConnections,
    canUpdateCompany,
    canViewCompany,
    clearAttempts,
    company,
    createToken,
    findInCompany,
    requireAuth,
    requireCompany,
    requireGuest,
    resolveTenant,
    throttle,
    tooManyAttempts,
} from './core.js';
import {
    validateActivity,
    validateAddress,
    validateCompany,
    validateCompanyUser,
    validateConnection,
    validateImport,
    validateOwner,
    validateOwnership,
    validateProperty,
} from './forms.js';
import { back, redirect, render } from './inertia.js';
import {
    activityFilters,
    activityQuery,
    addressFilters,
    addressQuery,
    companyQuery,
    importFilters,
    importQuery,
    ownerFilters,
    ownerQuery,
    propertyFilters,
    propertyQuery,
} from './listings.js';
import { paginate, perPage, Query, sortState } from './query.js';
import {
    activityResources,
    addressResource,
    companyResource,
    connectionResource,
    importResource,
    importResources,
    importRowResources,
    ownerResource,
    ownershipResources,
    propertiesWithAddress,
    propertyDetail,
    propertyResource,
} from './resources.js';
import { Routes, url } from './routes.js';
import { confirmed, email, max, minLength, required, string, validate, ValidationError } from './validation.js';

const flash = (req: Request, type: 'success' | 'error', message: string) => req.ctx.session?.flash(type, message);
const user = (req: Request): Row => req.ctx.user!;
const param = (req: Request, name: string) => String(req.params[name]);
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: config.uploadMaxKb * 1024 + 1, files: 1 } });

function login(req: Request, account: Row): void {
    const session = req.ctx.session!;
    session.regenerate();
    session.put('userId', account.id);
    session.forget(ACTING_COMPANY_KEY);
}

const passwordRules = [required, string, minLength(8)];

export function webRoutes(): Routes {
    const r = new Routes();

    /* ------------------------------------------------------------------ guest */

    r.get('home', '/', (req: Request, res: Response) => (req.ctx.user ? redirect(res, url('dashboard')) : render(req, res, 'Welcome')));

    r.get('login', '/login', requireGuest, (req: Request, res: Response) =>
        render(req, res, 'auth/Login', { canResetPassword: true, status: req.ctx.session?.flashed('status') ?? null }),
    );

    r.post(null, '/login', requireGuest, (req: Request, res: Response) => {
        const data = validate(req.body, { email: { rules: [required, string, email] }, password: { rules: [required, string] } });
        const key = `login:${String(data.email).toLowerCase()}|${req.ip}`;
        if (tooManyAttempts(key, 5)) throw ValidationError.withMessages({ email: 'Too many login attempts. Please try again in a minute.' });
        const account = db().get('SELECT * FROM users WHERE email = ?', [String(data.email).toLowerCase()]);
        if (!account || !verifyPassword(data.password, account.password)) {
            attempt(key, 5);
            throw ValidationError.withMessages({ email: 'These credentials do not match our records.' });
        }
        clearAttempts(key);
        const intended = req.ctx.session?.get<string>('intended');
        login(req, account);
        req.ctx.session?.forget('intended');
        redirect(res, intended && intended.startsWith('/') && !intended.startsWith('//') ? intended : url('dashboard'));
    });

    r.get('password.request', '/forgot-password', requireGuest, (req: Request, res: Response) =>
        render(req, res, 'auth/ForgotPassword', { status: req.ctx.session?.flashed('status') ?? null }),
    );

    r.post(
        'password.email',
        '/forgot-password',
        requireGuest,
        throttle(6, (req) => `forgot:${req.ip}`),
        (req: Request, res: Response) => {
            const data = validate(req.body, { email: { rules: [required, string, email] } });
            const address = String(data.email).toLowerCase();
            const account = db().get('SELECT id FROM users WHERE email = ?', [address]);
            if (account) {
                const token = randomToken(32);
                db().run(
                    'INSERT INTO password_reset_tokens (email, token, created_at) VALUES (?, ?, ?) ON CONFLICT(email) DO UPDATE SET token = excluded.token, created_at = excluded.created_at',
                    [address, sha256(token), now()],
                );
                // There is no mail server: the reset link is written to the server log instead.
                console.info(`Password reset link for ${address}: ${config.url}${url('password.reset', { token }, { email: address })}`);
            }
            req.ctx.session?.flash('status', 'A reset link will be sent if the account exists.');
            back(req, res, url('password.request'));
        },
    );

    r.get('password.reset', '/reset-password/:token', requireGuest, (req: Request, res: Response) =>
        render(req, res, 'auth/ResetPassword', { email: req.query.email ?? null, token: param(req, 'token') }),
    );

    r.post('password.store', '/reset-password', requireGuest, (req: Request, res: Response) => {
        const data = validate(req.body, {
            token: { rules: [required, string] },
            email: { rules: [required, string, email] },
            password: { rules: [...passwordRules, confirmed] },
        });
        const address = String(data.email).toLowerCase();
        const row = db().get('SELECT * FROM password_reset_tokens WHERE email = ?', [address]);
        const fresh = row && Date.parse(`${row.created_at.replace(' ', 'T')}Z`) > Date.now() - 60 * 60_000;
        if (!row || !fresh || row.token !== sha256(data.token))
            throw ValidationError.withMessages({ email: 'This password reset token is invalid.' });
        db().run('UPDATE users SET password = ?, updated_at = ? WHERE email = ?', [hashPassword(data.password), now(), address]);
        db().run('DELETE FROM password_reset_tokens WHERE email = ?', [address]);
        req.ctx.session?.flash('status', 'Your password has been reset.');
        redirect(res, url('login'));
    });

    /* ------------------------------------------------------------------ authenticated */

    r.use(requireAuth, resolveTenant);

    r.post('logout', '/logout', (req: Request, res: Response) => {
        req.ctx.session!.regenerate(true);
        req.ctx.user = null;
        redirect(res, '/');
    });

    /* settings */

    r.get(null, '/settings', (_req: Request, res: Response) => redirect(res, url('profile.edit')));
    r.get('profile.edit', '/settings/profile', (req: Request, res: Response) =>
        render(req, res, 'settings/Profile', { mustVerifyEmail: false, status: req.ctx.session?.flashed('status') ?? null }),
    );
    r.patch('profile.update', '/settings/profile', (req: Request, res: Response) => {
        const data = validate(req.body, { name: { rules: [required, string, max(191)] }, email: { rules: [required, string, email, max(191)] } });
        const address = String(data.email).toLowerCase();
        if (db().get('SELECT id FROM users WHERE email = ? AND id != ?', [address, user(req).id]))
            throw ValidationError.withMessages({ email: 'The email has already been taken.' });
        db().update('users', user(req).id, { name: data.name, email: address, updated_at: now() });
        redirect(res, url('profile.edit'));
    });
    r.delete('profile.destroy', '/settings/profile', (req: Request, res: Response) => {
        const data = validate(req.body, { password: { rules: [required, string] } });
        if (!verifyPassword(data.password, user(req).password)) throw ValidationError.withMessages({ password: 'The password is incorrect.' });
        if (user(req).is_platform_admin && Number(db().value('SELECT COUNT(*) FROM users WHERE is_platform_admin = 1')) <= 1) {
            throw ValidationError.withMessages({ password: 'The last platform administrator cannot delete their account.' });
        }
        db().run('DELETE FROM users WHERE id = ?', [user(req).id]);
        req.ctx.session!.regenerate(true);
        redirect(res, '/');
    });
    r.get('password.edit', '/settings/password', (req: Request, res: Response) =>
        render(req, res, 'settings/Password', { mustVerifyEmail: false, status: req.ctx.session?.flashed('status') ?? null }),
    );
    r.put('password.update', '/settings/password', (req: Request, res: Response) => {
        const data = validate(req.body, {
            current_password: { label: 'current password', rules: [required, string] },
            password: { rules: [...passwordRules, confirmed] },
        });
        if (!verifyPassword(data.current_password, user(req).password))
            throw ValidationError.withMessages({ current_password: 'The password is incorrect.' });
        db().update('users', user(req).id, { password: hashPassword(data.password), updated_at: now() });
        back(req, res, url('password.edit'));
    });
    r.get('api-tokens.index', '/settings/api-tokens', (req: Request, res: Response) =>
        render(req, res, 'settings/ApiTokens', {
            tokens: db()
                .all('SELECT id, name, last_used_at, created_at FROM personal_access_tokens WHERE user_id = ? ORDER BY created_at DESC, id DESC', [
                    user(req).id,
                ])
                .map((t) => ({
                    id: t.id,
                    name: t.name,
                    last_used_at: t.last_used_at ? `${t.last_used_at.replace(' ', 'T')}+00:00` : null,
                    created_at: `${t.created_at.replace(' ', 'T')}+00:00`,
                })),
            newToken: req.ctx.session?.flashed('new_token') ?? null,
        }),
    );
    r.post('api-tokens.store', '/settings/api-tokens', (req: Request, res: Response) => {
        const data = validate(req.body, { name: { rules: [required, string, max(100)] } });
        const { plainText } = createToken(user(req).id, data.name);
        req.ctx.session?.flash('new_token', plainText);
        flash(req, 'success', 'Token created. Copy it now; it will not be shown again.');
        back(req, res, url('api-tokens.index'));
    });
    r.delete('api-tokens.destroy', '/settings/api-tokens/:token', (req: Request, res: Response) => {
        db().run('DELETE FROM personal_access_tokens WHERE id = ? AND user_id = ?', [Number(param(req, 'token')) || 0, user(req).id]);
        flash(req, 'success', 'The token was revoked.');
        back(req, res, url('api-tokens.index'));
    });
    r.get('appearance', '/settings/appearance', (req: Request, res: Response) => render(req, res, 'settings/Appearance'));

    /* companies (not tenant-scoped: access is controlled by permissions) */

    const findCompany = (req: Request) => db().get('SELECT * FROM companies WHERE public_id = ?', [param(req, 'company')]) ?? abort(404);
    const activeConnectionFor = (companyId: number) => {
        const c = db().get('SELECT * FROM crm_connections WHERE company_id = ? AND is_active = 1', [companyId]);
        return c ? { id: c.public_id, name: c.name, provider: c.provider, provider_label: providerLabel(c.provider) } : null;
    };
    const companyWithCounts = (c: Row) =>
        companyResource(c, {
            users_count: c.users_count ?? db().value('SELECT COUNT(*) FROM users WHERE company_id = ?', [c.id]),
            properties_count: c.properties_count ?? db().value('SELECT COUNT(*) FROM properties WHERE company_id = ?', [c.id]),
            owners_count: c.owners_count ?? db().value('SELECT COUNT(*) FROM owners WHERE company_id = ?', [c.id]),
            active_connection: activeConnectionFor(c.id),
        });

    r.get('companies.index', '/companies', (req: Request, res: Response) =>
        render(req, res, 'companies/Index', {
            companies: paginate(companyQuery(req, user(req) as never), req, perPage(req), (rows: Row[]) => rows.map(companyWithCounts)),
            filters: Object.fromEntries(['search', 'status'].filter((k) => req.query[k]).map((k) => [k, req.query[k]])),
            sorting: sortState(req, 'name', 'asc'),
            canCreate: canManageCompanies(user(req)),
        }),
    );
    r.get('companies.create', '/companies/create', (req: Request, res: Response) => {
        authorize(canManageCompanies(user(req)));
        return render(req, res, 'companies/Form', { company: null });
    });
    r.post('companies.store', '/companies', (req: Request, res: Response) => {
        authorize(canManageCompanies(user(req)));
        const created = createCompany(validateCompany(req, null));
        flash(req, 'success', `${created.name} was created.`);
        redirect(res, url('companies.show', { company: created.public_id }));
    });
    r.get('companies.show', '/companies/:company', (req: Request, res: Response) => {
        const c = findCompany(req);
        authorize(canViewCompany(user(req), c));
        return render(req, res, 'companies/Show', {
            company: companyWithCounts(c),
            connections: db()
                .all('SELECT * FROM crm_connections WHERE company_id = ? ORDER BY created_at DESC, id DESC', [c.id])
                .map((x) => connectionResource(x)),
            users: db()
                .all('SELECT id, name, email, role FROM users WHERE company_id = ? ORDER BY name', [c.id])
                .map((u) => ({ id: u.id, name: u.name, email: u.email, role: USER_ROLES[u.role as UserRole] ?? null })),
            canUpdate: canUpdateCompany(user(req), c),
            canSwitch: canManageCompanies(user(req)),
        });
    });
    r.get('companies.edit', '/companies/:company/edit', (req: Request, res: Response) => {
        const c = findCompany(req);
        authorize(canUpdateCompany(user(req), c));
        return render(req, res, 'companies/Form', { company: companyResource(c) });
    });
    r.patch('companies.update', '/companies/:company', (req: Request, res: Response) => {
        const c = findCompany(req);
        authorize(canUpdateCompany(user(req), c));
        const data = validateCompany(req, c);
        if ('is_active' in data) data.is_active = data.is_active ? 1 : 0;
        db().update('companies', c.id, { ...data, updated_at: now() });
        flash(req, 'success', 'Company details were saved.');
        redirect(res, url('companies.show', { company: c.public_id }));
    });
    r.post('companies.users.store', '/companies/:company/users', (req: Request, res: Response) => {
        const c = findCompany(req);
        authorize(canUpdateCompany(user(req), c));
        const data = validateCompanyUser(req);
        db().insert('users', {
            company_id: c.id,
            name: data.name,
            email: String(data.email).toLowerCase(),
            role: data.role,
            password: hashPassword(data.password),
            created_at: now(),
            updated_at: now(),
        });
        flash(req, 'success', `${data.name} was added to ${c.name}.`);
        back(req, res, url('companies.show', { company: c.public_id }));
    });
    r.delete('companies.users.destroy', '/companies/:company/users/:user', (req: Request, res: Response) => {
        const c = findCompany(req);
        authorize(canUpdateCompany(user(req), c));
        const member = db().get('SELECT * FROM users WHERE id = ? AND company_id = ?', [Number(param(req, 'user')) || 0, c.id]) ?? abort(404);
        if (member.id === user(req).id) {
            flash(req, 'error', 'You cannot remove yourself from the company.');
        } else {
            db().run('DELETE FROM users WHERE id = ?', [member.id]);
            flash(req, 'success', `${member.name} was removed.`);
        }
        back(req, res, url('companies.show', { company: c.public_id }));
    });
    r.post('companies.switch', '/companies/:company/switch', (req: Request, res: Response) => {
        authorize(canManageCompanies(user(req)));
        const c = findCompany(req);
        req.ctx.session?.put(ACTING_COMPANY_KEY, c.id);
        flash(req, 'success', `You are now working in ${c.name}.`);
        redirect(res, req.body?.redirect === 'connections' ? url('crm-connections.index') : url('dashboard'));
    });

    /* ------------------------------------------------------------------ tenant-scoped */

    r.use(requireCompany);

    r.get('dashboard', '/dashboard', (req: Request, res: Response) => {
        const id = company(req).id;
        return render(req, res, 'Dashboard', {
            stats: () => dashboardSummary(id),
            recentActivity: () => recentActivity(id),
            recentImports: () => recentImports(id),
        });
    });

    /* properties */

    r.get('properties.owner-options', '/properties/owner-options', (req: Request, res: Response) => {
        const search = typeof req.query.search === 'string' ? req.query.search : '';
        const query = new Query('owners').where('company_id = ?', [company(req).id]).orderBy('display_name');
        if (search) query.where('display_name LIKE ? OR email LIKE ? OR external_reference LIKE ?', [`%${search}%`, `%${search}%`, `%${search}%`]);
        res.json({ data: query.all(15).map((o) => ownerResource(o)) });
    });
    r.get('properties.index', '/properties', (req: Request, res: Response) =>
        render(req, res, 'properties/Index', {
            properties: paginate(propertyQuery(req, company(req).id), req, perPage(req), propertiesWithAddress),
            filters: propertyFilters(req),
            sorting: sortState(req, 'created_at'),
            options: allOptions(),
        }),
    );
    r.get('properties.create', '/properties/create', (req: Request, res: Response) => {
        const address =
            typeof req.query.address === 'string'
                ? db().get('SELECT * FROM addresses WHERE public_id = ? AND company_id = ?', [req.query.address, company(req).id])
                : undefined;
        return render(req, res, 'properties/Form', { property: null, address: address ? addressResource(address) : null, options: allOptions() });
    });
    r.post('properties.store', '/properties', (req: Request, res: Response) => {
        const property = saveProperty(company(req).id, validateProperty(req, null), manual(user(req).id));
        flash(req, 'success', 'The property was created.');
        redirect(res, url('properties.show', { property: property.public_id }));
    });
    r.get('properties.show', '/properties/:property', (req: Request, res: Response) => {
        const property = findInCompany('properties', param(req, 'property'), req);
        return render(req, res, 'properties/Show', {
            property: () => propertyDetail(property),
            activities: () =>
                activityResources(
                    db().all('SELECT * FROM property_activities WHERE property_id = ? ORDER BY event_date DESC, id DESC LIMIT 200', [property.id]),
                    { user: true },
                ),
            otherListings: () =>
                db()
                    .all('SELECT * FROM properties WHERE address_id = ? AND id != ? ORDER BY created_at DESC, id DESC', [
                        property.address_id,
                        property.id,
                    ])
                    .map((p) => propertyResource(p)),
            sourceData: property.source_data ? JSON.parse(property.source_data) : null,
            options: allOptions(),
        });
    });
    r.get('properties.edit', '/properties/:property/edit', (req: Request, res: Response) => {
        const property = findInCompany('properties', param(req, 'property'), req);
        const address = db().get('SELECT * FROM addresses WHERE id = ?', [property.address_id])!;
        return render(req, res, 'properties/Form', {
            property: propertyResource(property),
            address: addressResource(address),
            options: allOptions(),
        });
    });
    const updatePropertyHandler = (req: Request, res: Response) => {
        const property = findInCompany('properties', param(req, 'property'), req);
        saveProperty(company(req).id, validateProperty(req, property), manual(user(req).id), property);
        flash(req, 'success', 'The property was updated.');
        redirect(res, url('properties.show', { property: property.public_id }));
    };
    r.put('properties.update', '/properties/:property', updatePropertyHandler);
    r.patch('properties.update', '/properties/:property', updatePropertyHandler);
    r.post('properties.activities.store', '/properties/:property/activities', (req: Request, res: Response) => {
        const property = findInCompany('properties', param(req, 'property'), req);
        const data = validateActivity(req);
        recordActivity(
            property,
            data.event_type as ActivityType,
            manual(user(req).id),
            data.metadata ?? {},
            data.description ?? null,
            data.event_date ? new Date(data.event_date) : null,
        );
        flash(req, 'success', 'The activity was recorded.');
        back(req, res, url('properties.show', { property: property.public_id }));
    });

    /* addresses */

    r.get('addresses.options', '/addresses/options', (req: Request, res: Response) => {
        const query = new Query('addresses').where('company_id = ?', [company(req).id]).orderBy('postcode_normalised');
        const search = addressSearch(typeof req.query.search === 'string' ? req.query.search : undefined);
        if (search) query.where(search.sql, search.params);
        res.json({ data: query.all(15).map((a) => ({ id: a.public_id, single_line: singleLine(a), uprn: a.uprn })) });
    });
    r.get('addresses.index', '/addresses', (req: Request, res: Response) =>
        render(req, res, 'addresses/Index', {
            addresses: paginate(addressQuery(req, company(req).id), req, perPage(req), (rows: Row[]) => rows.map((a) => addressResource(a))),
            filters: addressFilters(req),
            sorting: sortState(req, 'postcode', 'asc'),
            towns: () =>
                db()
                    .all('SELECT DISTINCT town FROM addresses WHERE company_id = ? AND town IS NOT NULL ORDER BY town', [company(req).id])
                    .map((t) => t.town),
        }),
    );
    r.get('addresses.create', '/addresses/create', (req: Request, res: Response) => render(req, res, 'addresses/Form', { address: null }));
    r.post('addresses.store', '/addresses', (req: Request, res: Response) => {
        const address = createAddress(company(req).id, validateAddress(req, null));
        flash(req, 'success', 'The address was created.');
        redirect(res, url('addresses.show', { address: address.public_id }));
    });
    r.get('addresses.show', '/addresses/:address', (req: Request, res: Response) => {
        const address = findInCompany('addresses', param(req, 'address'), req);
        return render(req, res, 'addresses/Show', {
            address: addressResource(address),
            listings: db()
                .all(
                    'SELECT p.*, (SELECT COUNT(*) FROM ownerships o WHERE o.property_id = p.id) AS ownerships_count FROM properties p WHERE p.address_id = ? ORDER BY p.created_at DESC, p.id DESC',
                    [address.id],
                )
                .map((p) => propertyResource(p)),
        });
    });
    r.get('addresses.edit', '/addresses/:address/edit', (req: Request, res: Response) =>
        render(req, res, 'addresses/Form', { address: addressResource(findInCompany('addresses', param(req, 'address'), req)) }),
    );
    const updateAddressHandler = (req: Request, res: Response) => {
        const address = findInCompany('addresses', param(req, 'address'), req);
        updateAddress(address, validateAddress(req, address));
        flash(req, 'success', 'The address was updated.');
        redirect(res, url('addresses.show', { address: address.public_id }));
    };
    r.put('addresses.update', '/addresses/:address', updateAddressHandler);
    r.patch('addresses.update', '/addresses/:address', updateAddressHandler);

    /* owners */

    const ownerListing = (role: string | null) => (req: Request, res: Response) =>
        render(req, res, 'owners/Index', {
            owners: paginate(ownerQuery(req, company(req).id, role), req, perPage(req), (rows: Row[]) => rows.map((o) => ownerResource(o))),
            filters: ownerFilters(req),
            sorting: sortState(req, 'display_name', 'asc'),
            role,
            options: allOptions(),
        });
    r.get('owners.index', '/owners', ownerListing(null));
    r.get('vendors.index', '/vendors', ownerListing('vendor'));
    r.get('landlords.index', '/landlords', ownerListing('landlord'));
    r.get('owners.create', '/owners/create', (req: Request, res: Response) =>
        render(req, res, 'owners/Form', { owner: null, options: allOptions() }),
    );
    r.post('owners.store', '/owners', (req: Request, res: Response) => {
        const owner = createOwner(company(req).id, validateOwner(req, null));
        flash(req, 'success', `${owner.display_name} was created.`);
        redirect(res, url('owners.show', { owner: owner.public_id }));
    });
    r.get('owners.show', '/owners/:owner', (req: Request, res: Response) => {
        const owner = findInCompany('owners', param(req, 'owner'), req);
        const ownerships = db().all('SELECT * FROM ownerships WHERE owner_id = ? ORDER BY created_at DESC, id DESC', [owner.id]);
        return render(req, res, 'owners/Show', {
            owner: ownerResource(owner),
            ownerships: ownershipResources(ownerships, { property: true }),
            roleSummary: { vendor: ownerships.filter((o) => o.is_vendor).length, landlord: ownerships.filter((o) => o.is_landlord).length },
        });
    });
    r.get('owners.edit', '/owners/:owner/edit', (req: Request, res: Response) =>
        render(req, res, 'owners/Form', { owner: ownerResource(findInCompany('owners', param(req, 'owner'), req)), options: allOptions() }),
    );
    const updateOwnerHandler = (req: Request, res: Response) => {
        const owner = findInCompany('owners', param(req, 'owner'), req);
        updateOwner(owner, validateOwner(req, owner));
        flash(req, 'success', 'Owner details were saved.');
        redirect(res, url('owners.show', { owner: owner.public_id }));
    };
    r.put('owners.update', '/owners/:owner', updateOwnerHandler);
    r.patch('owners.update', '/owners/:owner', updateOwnerHandler);

    /* ownerships */

    r.post('ownerships.store', '/ownerships', (req: Request, res: Response) => {
        const data = validateOwnership(req, null);
        createOwnership(company(req).id, ownershipValues(data, data.property!, data.owner!), manual(user(req).id));
        flash(req, 'success', `${data.owner!.display_name} was associated with the property.`);
        back(req, res);
    });
    r.patch('ownerships.update', '/ownerships/:ownership', (req: Request, res: Response) => {
        const ownership = findInCompany('ownerships', param(req, 'ownership'), req);
        updateOwnership(ownership, ownershipChanges(validateOwnership(req, ownership)), manual(user(req).id));
        flash(req, 'success', 'The ownership roles were updated.');
        back(req, res);
    });
    r.delete('ownerships.destroy', '/ownerships/:ownership', (req: Request, res: Response) => {
        const ownership = findInCompany('ownerships', param(req, 'ownership'), req);
        db().run('DELETE FROM ownerships WHERE id = ?', [ownership.id]);
        flash(req, 'success', 'The owner was removed from the property.');
        back(req, res);
    });

    /* activity */

    r.get('activity.index', '/activity', (req: Request, res: Response) =>
        render(req, res, 'activity/Index', {
            activities: paginate(activityQuery(req, company(req).id), req, perPage(req), (rows: Row[]) =>
                activityResources(rows, { property: true, user: true }),
            ),
            filters: activityFilters(req),
            sorting: sortState(req, 'event_date'),
            options: allOptions(),
        }),
    );

    /* CRM connections */

    const connectionsList = (companyId: number) =>
        db()
            .all(
                'SELECT c.*, (SELECT COUNT(*) FROM data_imports i WHERE i.crm_connection_id = c.id) AS imports_count FROM crm_connections c WHERE c.company_id = ? ORDER BY c.is_active DESC, c.created_at DESC, c.id DESC',
                [companyId],
            )
            .map((c) => connectionResource(c, { imports_count: c.imports_count }));

    r.get('crm-connections.index', '/crm-connections', (req: Request, res: Response) =>
        render(req, res, 'connections/Index', {
            connections: connectionsList(company(req).id),
            providers: describeProviders(),
            canManage: canManageConnections(user(req)),
        }),
    );
    r.get('crm-connections.create', '/crm-connections/create', (req: Request, res: Response) => {
        authorize(canManageConnections(user(req)));
        return render(req, res, 'connections/Form', { connection: null, providers: describeProviders() });
    });
    r.post('crm-connections.store', '/crm-connections', (req: Request, res: Response) => {
        authorize(canManageConnections(user(req)));
        const { values, credentials, activate } = validateConnection(req, null);
        let connection = createConnection(company(req).id, { ...(values as { provider: string; name: string }), credentials });
        if (activate || !db().get('SELECT id FROM crm_connections WHERE company_id = ? AND is_active = 1', [company(req).id]))
            connection = activateConnection(connection);
        flash(req, 'success', `${connection.name} was saved${connection.is_active ? ' and is now the active connection.' : '.'}`);
        redirect(res, url('crm-connections.index'));
    });
    const findConnection = (req: Request) => findInCompany('crm_connections', param(req, 'connection'), req);
    r.get('crm-connections.edit', '/crm-connections/:connection/edit', (req: Request, res: Response) => {
        authorize(canManageConnections(user(req)));
        return render(req, res, 'connections/Form', { connection: connectionResource(findConnection(req)), providers: describeProviders() });
    });
    r.patch('crm-connections.update', '/crm-connections/:connection', (req: Request, res: Response) => {
        authorize(canManageConnections(user(req)));
        let connection = findConnection(req);
        const { values, credentials, activate } = validateConnection(req, connection);
        connection = updateConnection(connection, values, credentials);
        if (activate) activateConnection(connection);
        flash(req, 'success', 'The connection was updated.');
        redirect(res, url('crm-connections.index'));
    });
    r.delete('crm-connections.destroy', '/crm-connections/:connection', (req: Request, res: Response) => {
        authorize(canManageConnections(user(req)));
        db().run('DELETE FROM crm_connections WHERE id = ?', [findConnection(req).id]);
        flash(req, 'success', 'The connection was deleted. Imported records were kept.');
        redirect(res, url('crm-connections.index'));
    });
    r.post('crm-connections.activate', '/crm-connections/:connection/activate', (req: Request, res: Response) => {
        authorize(canManageConnections(user(req)));
        const connection = activateConnection(findConnection(req));
        flash(req, 'success', `${connection.name} is now the active CRM connection. Any other connection was deactivated.`);
        back(req, res, url('crm-connections.index'));
    });
    r.post('crm-connections.deactivate', '/crm-connections/:connection/deactivate', (req: Request, res: Response) => {
        authorize(canManageConnections(user(req)));
        const connection = deactivateConnection(findConnection(req));
        flash(req, 'success', `${connection.name} was deactivated.`);
        back(req, res, url('crm-connections.index'));
    });
    r.post('crm-connections.test', '/crm-connections/:connection/test', async (req: Request, res: Response) => {
        authorize(canManageConnections(user(req)));
        const result = await testConnection(findConnection(req));
        if (result.successful) {
            flash(
                req,
                'success',
                result.message +
                    (result.availableRecords !== null && result.availableRecords !== undefined
                        ? ` ${result.availableRecords} properties are available.`
                        : ''),
            );
        } else {
            flash(req, 'error', `Connection test failed: ${result.message}`);
        }
        back(req, res, url('crm-connections.index'));
    });

    /* imports */

    r.get('imports.index', '/imports', (req: Request, res: Response) =>
        render(req, res, 'imports/Index', {
            imports: paginate(importQuery(req, company(req).id), req, perPage(req), (rows: Row[]) => importResources(rows)),
            filters: importFilters(req),
            sorting: sortState(req, 'created_at'),
            options: allOptions(),
        }),
    );
    r.get('imports.create', '/imports/create', (req: Request, res: Response) =>
        render(req, res, 'imports/Create', { providers: describeProviders(), samples: sampleCatalogue(), maxUploadKb: config.uploadMaxKb }),
    );
    r.post(
        'imports.store',
        '/imports',
        throttle(30, (req) => `imports:${req.ctx.user?.id}`),
        upload.single('file'),
        async (req: Request, res: Response) => {
            const { provider, sourceType } = validateImport(req, req.file, config.uploadMaxKb);
            const imp = await importFromFile(company(req), user(req), provider, req.file!, sourceType);
            flash(req, 'success', 'The file was uploaded and the import has started.');
            redirect(res, url('imports.show', { import: imp.public_id }));
        },
    );
    r.post(
        'imports.api',
        '/imports/api',
        throttle(30, (req) => `imports:${req.ctx.user?.id}`),
        async (req: Request, res: Response) => {
            const imp = await importFromApi(company(req), user(req)).catch((error) => {
                // The import page has no field for this error, so also show it as a message.
                if (error instanceof ValidationError) flash(req, 'error', error.message);
                throw error;
            });
            flash(req, 'success', 'The CRM API import has started.');
            redirect(res, url('imports.show', { import: imp.public_id }));
        },
    );
    r.get('imports.show', '/imports/:import', (req: Request, res: Response) => {
        const imp = findInCompany('data_imports', param(req, 'import'), req);
        const outcome =
            typeof req.query.outcome === 'string' && ['created', 'updated', 'rejected'].includes(req.query.outcome) ? req.query.outcome : null;
        const rows = new Query('data_import_rows')
            .where('data_import_id = ?', [imp.id])
            .orderBy("CASE WHEN outcome = 'rejected' THEN 0 ELSE 1 END")
            .orderBy('row_number');
        if (outcome) rows.where('outcome = ?', [outcome]);
        return render(req, res, 'imports/Show', {
            import: importResource(imp, { user: true, connection: true }),
            rows: paginate(rows, req, 25, importRowResources),
            outcome: req.query.outcome ?? null,
        });
    });

    /* sample data */

    r.get('sample-data.download', '/sample-data/*file', (req: Request, res: Response) => {
        const raw = req.params.file as unknown;
        const file = Array.isArray(raw) ? raw.join('/') : String(raw);
        const resolved = /^[a-z0-9-]+\/[a-z0-9-]+\.(csv|json)$/.test(file) ? samplePath(file) : null;
        if (!resolved) abort(404);
        res.download(resolved!, path.basename(file));
    });

    return r;
}

/* ------------------------------------------------------------------ shared helpers */

export function createCompany(data: Record<string, unknown>): Row {
    const base = slugify(String(data.name)) || 'company';
    let slug = base;
    for (let i = 2; db().get('SELECT id FROM companies WHERE slug = ?', [slug]); i++) slug = `${base}-${i}`;
    const id = db().insert('companies', {
        ...data,
        is_active: data.is_active === false ? 0 : 1,
        public_id: ulid(),
        slug,
        created_at: now(),
        updated_at: now(),
    });
    return db().get('SELECT * FROM companies WHERE id = ?', [id])!;
}

export function ownershipValues(data: Record<string, any>, property: Row, owner: Row) {
    return {
        property_id: property.id,
        owner_id: owner.id,
        is_vendor: data.is_vendor ? 1 : 0,
        is_landlord: data.is_landlord ? 1 : 0,
        is_primary_contact: data.is_primary_contact ? 1 : 0,
        ownership_share: data.ownership_share ?? null,
        started_at: data.started_at ?? null,
        ended_at: data.ended_at ?? null,
    };
}

export function ownershipChanges(data: Record<string, any>) {
    const changes: Record<string, number | string | null> = {};
    for (const key of ['is_vendor', 'is_landlord', 'is_primary_contact']) if (key in data) changes[key] = data[key] ? 1 : 0;
    for (const key of ['ownership_share', 'started_at', 'ended_at']) if (key in data) changes[key] = data[key];
    return changes;
}
