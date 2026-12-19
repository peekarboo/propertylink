import type { Request, Response } from 'express';
import multer from 'multer';
import { config } from '../config.js';
import { describeProviders } from '../crm/registry.js';
import { db, now, type Row } from '../db/database.js';
import { verifyPassword } from '../domain/crypto.js';
import type { ActivityType } from '../domain/enums.js';
import { manual, recordActivity } from '../services/activity.js';
import { createAddress, updateAddress } from '../services/addresses.js';
import { testConnection } from '../services/connections.js';
import { dashboardSummary } from '../services/dashboard.js';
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
    authorize,
    canManageCompanies,
    canManageConnections,
    canUpdateCompany,
    canViewCompany,
    company,
    createToken,
    findInCompany,
    loadTokenUser,
    requireAuth,
    requireCompany,
    resolveTenant,
    throttle,
} from './core.js';
import {
    validateActivity,
    validateAddress,
    validateCompany,
    validateConnection,
    validateImport,
    validateOwner,
    validateOwnership,
    validateProperty,
} from './forms.js';
import { activityQuery, addressQuery, companyQuery, importQuery, ownerQuery, propertyQuery } from './listings.js';
import { apiCollection, paginate, perPage, Query, sort } from './query.js';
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
import { Routes } from './routes.js';
import { email, max, required, string, validate, ValidationError } from './validation.js';
import { createCompany, ownershipChanges, ownershipValues } from './web.js';

const param = (req: Request, name: string) => String(req.params[name]);
const user = (req: Request): Row => req.ctx.user!;
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: config.uploadMaxKb * 1024 + 1, files: 1 } });

function withCounts(c: Row) {
    const connection = db().get('SELECT * FROM crm_connections WHERE company_id = ? AND is_active = 1', [c.id]);
    return companyResource(c, {
        users_count: c.users_count ?? db().value('SELECT COUNT(*) FROM users WHERE company_id = ?', [c.id]),
        properties_count: c.properties_count ?? db().value('SELECT COUNT(*) FROM properties WHERE company_id = ?', [c.id]),
        owners_count: c.owners_count ?? db().value('SELECT COUNT(*) FROM owners WHERE company_id = ?', [c.id]),
        active_connection: connection ? { id: connection.public_id, name: connection.name, provider: connection.provider } : null,
    });
}

const one = (res: Response, data: unknown, status = 200) => res.status(status).json({ data });

/** Version 1 of the JSON API (documented in docs/API.md), mounted at /api/v1. */
export function apiRoutes(): Routes {
    const r = new Routes('/api/v1');
    const apiThrottle = throttle(120, (req) => `api:${req.ctx.user?.id ?? req.ip}`);

    r.post(
        'api.v1.auth.token',
        '/auth/token',
        throttle(10, (req) => `token:${req.ip}`),
        (req: Request, res: Response) => {
            const data = validate(req.body, {
                email: { rules: [required, string, email] },
                password: { rules: [required, string] },
                device_name: { label: 'device name', rules: [required, string, max(100)] },
            });
            const account = db().get('SELECT * FROM users WHERE email = ?', [String(data.email).toLowerCase()]);
            if (!account || !verifyPassword(data.password, account.password))
                throw ValidationError.withMessages({ email: 'The provided credentials are incorrect.' });
            res.status(201).json({
                token: createToken(account.id, data.device_name).plainText,
                token_type: 'Bearer',
                user: { name: account.name, email: account.email, is_platform_admin: !!account.is_platform_admin },
            });
        },
    );

    r.use(loadTokenUser, requireAuth, resolveTenant, apiThrottle);

    r.delete('api.v1.auth.logout', '/auth/token', (req: Request, res: Response) => {
        if (req.ctx.token) db().run('DELETE FROM personal_access_tokens WHERE id = ?', [req.ctx.token.id]);
        res.status(204).end();
    });
    r.get('api.v1.me', '/me', (req: Request, res: Response) => {
        const c = req.ctx.company;
        one(res, {
            name: user(req).name,
            email: user(req).email,
            role: user(req).role,
            is_platform_admin: !!user(req).is_platform_admin,
            company: c ? { id: c.public_id, name: c.name } : null,
        });
    });

    /* companies */

    const findCompany = (req: Request) => db().get('SELECT * FROM companies WHERE public_id = ?', [param(req, 'company')]) ?? abort(404);
    r.get('api.v1.companies.index', '/companies', (req: Request, res: Response) => {
        res.json(apiCollection(paginate(companyQuery(req, user(req) as never), req, perPage(req), (rows: Row[]) => rows.map(withCounts))));
    });
    r.post('api.v1.companies.store', '/companies', (req: Request, res: Response) => {
        authorize(canManageCompanies(user(req)));
        one(res, withCounts(createCompany(validateCompany(req, null))), 201);
    });
    r.get('api.v1.companies.show', '/companies/:company', (req: Request, res: Response) => {
        const c = findCompany(req);
        authorize(canViewCompany(user(req), c));
        one(res, withCounts(c));
    });
    r.patch('api.v1.companies.update', '/companies/:company', (req: Request, res: Response) => {
        const c = findCompany(req);
        authorize(canUpdateCompany(user(req), c));
        const data = validateCompany(req, c);
        if ('is_active' in data) data.is_active = data.is_active ? 1 : 0;
        db().update('companies', c.id, { ...data, updated_at: now() });
        one(res, withCounts(db().get('SELECT * FROM companies WHERE id = ?', [c.id])!));
    });
    r.get('api.v1.crm-providers.index', '/crm-providers', (_req: Request, res: Response) => one(res, describeProviders()));

    /* ------------------------------------------------------------------ tenant-scoped */

    r.use(requireCompany);

    r.get('api.v1.dashboard', '/dashboard', (req: Request, res: Response) => one(res, dashboardSummary(company(req).id)));

    /* properties */

    r.get('api.v1.properties.index', '/properties', (req: Request, res: Response) => {
        res.json(apiCollection(paginate(propertyQuery(req, company(req).id), req, perPage(req), propertiesWithAddress)));
    });
    r.post('api.v1.properties.store', '/properties', (req: Request, res: Response) => {
        const property = saveProperty(company(req).id, validateProperty(req, null), manual(user(req).id));
        one(res, propertyDetail(property), 201);
    });
    r.get('api.v1.properties.show', '/properties/:property', (req: Request, res: Response) =>
        one(res, propertyDetail(findInCompany('properties', param(req, 'property'), req))),
    );
    const updateProperty = (req: Request, res: Response) => {
        const property = findInCompany('properties', param(req, 'property'), req);
        one(res, propertyDetail(saveProperty(company(req).id, validateProperty(req, property), manual(user(req).id), property)));
    };
    r.put('api.v1.properties.update', '/properties/:property', updateProperty);
    r.patch('api.v1.properties.update', '/properties/:property', updateProperty);
    r.get('api.v1.properties.owners', '/properties/:property/owners', (req: Request, res: Response) => {
        const property = findInCompany('properties', param(req, 'property'), req);
        one(res, ownershipResources(db().all('SELECT * FROM ownerships WHERE property_id = ? ORDER BY id', [property.id]), { owner: true }));
    });
    r.get('api.v1.properties.activities.index', '/properties/:property/activities', (req: Request, res: Response) => {
        const property = findInCompany('properties', param(req, 'property'), req);
        res.json(
            apiCollection(
                paginate(activityQuery(req, company(req).id, property.id), req, perPage(req, 50), (rows: Row[]) =>
                    activityResources(rows, { user: true }),
                ),
            ),
        );
    });
    r.post('api.v1.properties.activities.store', '/properties/:property/activities', (req: Request, res: Response) => {
        const property = findInCompany('properties', param(req, 'property'), req);
        const data = validateActivity(req);
        const activity = recordActivity(
            property,
            data.event_type as ActivityType,
            manual(user(req).id),
            data.metadata ?? {},
            data.description ?? null,
            data.event_date ? new Date(data.event_date) : null,
        );
        one(res, activityResources([activity])[0], 201);
    });

    /* addresses */

    r.get('api.v1.addresses.index', '/addresses', (req: Request, res: Response) => {
        res.json(
            apiCollection(paginate(addressQuery(req, company(req).id), req, perPage(req), (rows: Row[]) => rows.map((a) => addressResource(a)))),
        );
    });
    r.post('api.v1.addresses.store', '/addresses', (req: Request, res: Response) =>
        one(res, addressResource(createAddress(company(req).id, validateAddress(req, null))), 201),
    );
    r.get('api.v1.addresses.show', '/addresses/:address', (req: Request, res: Response) => {
        const address = findInCompany('addresses', param(req, 'address'), req);
        const properties = db().all('SELECT * FROM properties WHERE address_id = ? ORDER BY created_at DESC, id DESC', [address.id]);
        one(res, addressResource({ ...address, properties_count: properties.length }, { properties: properties.map((p) => propertyResource(p)) }));
    });
    const updateAddressHandler = (req: Request, res: Response) => {
        const address = findInCompany('addresses', param(req, 'address'), req);
        one(res, addressResource(updateAddress(address, validateAddress(req, address))));
    };
    r.put('api.v1.addresses.update', '/addresses/:address', updateAddressHandler);
    r.patch('api.v1.addresses.update', '/addresses/:address', updateAddressHandler);

    /* owners */

    const ownerListing = (role: string | null) => (req: Request, res: Response) => {
        res.json(
            apiCollection(paginate(ownerQuery(req, company(req).id, role), req, perPage(req), (rows: Row[]) => rows.map((o) => ownerResource(o)))),
        );
    };
    r.get('api.v1.owners.index', '/owners', ownerListing(null));
    r.get('api.v1.vendors.index', '/vendors', ownerListing('vendor'));
    r.get('api.v1.landlords.index', '/landlords', ownerListing('landlord'));
    r.post('api.v1.owners.store', '/owners', (req: Request, res: Response) =>
        one(res, ownerResource(createOwner(company(req).id, validateOwner(req, null))), 201),
    );
    r.get('api.v1.owners.show', '/owners/:owner', (req: Request, res: Response) => {
        const owner = findInCompany('owners', param(req, 'owner'), req);
        one(
            res,
            ownerResource(owner, {
                properties: ownershipResources(db().all('SELECT * FROM ownerships WHERE owner_id = ? ORDER BY id', [owner.id]), { property: true }),
            }),
        );
    });
    const updateOwnerHandler = (req: Request, res: Response) => {
        const owner = findInCompany('owners', param(req, 'owner'), req);
        one(res, ownerResource(updateOwner(owner, validateOwner(req, owner))));
    };
    r.put('api.v1.owners.update', '/owners/:owner', updateOwnerHandler);
    r.patch('api.v1.owners.update', '/owners/:owner', updateOwnerHandler);
    r.get('api.v1.owners.properties', '/owners/:owner/properties', (req: Request, res: Response) => {
        const owner = findInCompany('owners', param(req, 'owner'), req);
        one(res, ownershipResources(db().all('SELECT * FROM ownerships WHERE owner_id = ? ORDER BY id', [owner.id]), { property: true }));
    });

    /* ownerships */

    const ownershipOut = (o: Row) => ownershipResources([o], { owner: true, property: true })[0];
    r.get('api.v1.ownerships.index', '/ownerships', (req: Request, res: Response) => {
        const companyId = company(req).id;
        const query = new Query('ownerships').where('company_id = ?', [companyId]);
        if (typeof req.query.property === 'string')
            query.where('property_id = (SELECT id FROM properties WHERE public_id = ? AND company_id = ?)', [req.query.property, companyId]);
        if (typeof req.query.owner === 'string')
            query.where('owner_id = (SELECT id FROM owners WHERE public_id = ? AND company_id = ?)', [req.query.owner, companyId]);
        if (req.query.role === 'vendor') query.where('is_vendor = 1');
        if (req.query.role === 'landlord') query.where('is_landlord = 1');
        sort(query, req, { created_at: 'created_at' }, 'created_at');
        res.json(apiCollection(paginate(query, req, perPage(req), (rows: Row[]) => ownershipResources(rows, { owner: true, property: true }))));
    });
    r.post('api.v1.ownerships.store', '/ownerships', (req: Request, res: Response) => {
        const data = validateOwnership(req, null);
        one(res, ownershipOut(createOwnership(company(req).id, ownershipValues(data, data.property!, data.owner!), manual(user(req).id))), 201);
    });
    r.get('api.v1.ownerships.show', '/ownerships/:ownership', (req: Request, res: Response) =>
        one(res, ownershipOut(findInCompany('ownerships', param(req, 'ownership'), req))),
    );
    const updateOwnershipHandler = (req: Request, res: Response) => {
        const ownership = findInCompany('ownerships', param(req, 'ownership'), req);
        one(res, ownershipOut(updateOwnership(ownership, ownershipChanges(validateOwnership(req, ownership)), manual(user(req).id))));
    };
    r.put('api.v1.ownerships.update', '/ownerships/:ownership', updateOwnershipHandler);
    r.patch('api.v1.ownerships.update', '/ownerships/:ownership', updateOwnershipHandler);
    r.delete('api.v1.ownerships.destroy', '/ownerships/:ownership', (req: Request, res: Response) => {
        db().run('DELETE FROM ownerships WHERE id = ?', [findInCompany('ownerships', param(req, 'ownership'), req).id]);
        res.status(204).end();
    });

    /* activity */

    r.get('api.v1.activities.index', '/activities', (req: Request, res: Response) => {
        res.json(
            apiCollection(
                paginate(activityQuery(req, company(req).id), req, perPage(req), (rows: Row[]) =>
                    activityResources(rows, { property: true, user: true }),
                ),
            ),
        );
    });

    /* CRM connections */

    const findConnection = (req: Request) => findInCompany('crm_connections', param(req, 'connection'), req);
    const connectionOut = (c: Row) =>
        connectionResource(c, { imports_count: Number(db().value('SELECT COUNT(*) FROM data_imports WHERE crm_connection_id = ?', [c.id])) });
    r.get('api.v1.crm-connections.index', '/crm-connections', (req: Request, res: Response) => {
        one(
            res,
            db()
                .all('SELECT * FROM crm_connections WHERE company_id = ? ORDER BY is_active DESC, created_at DESC, id DESC', [company(req).id])
                .map(connectionOut),
        );
    });
    r.post('api.v1.crm-connections.store', '/crm-connections', (req: Request, res: Response) => {
        authorize(canManageConnections(user(req)));
        const { values, credentials, activate } = validateConnection(req, null);
        let connection = createConnection(company(req).id, { ...(values as { provider: string; name: string }), credentials });
        if (activate) connection = activateConnection(connection);
        one(res, connectionOut(connection), 201);
    });
    r.get('api.v1.crm-connections.show', '/crm-connections/:connection', (req: Request, res: Response) =>
        one(res, connectionOut(findConnection(req))),
    );
    const updateConnectionHandler = (req: Request, res: Response) => {
        authorize(canManageConnections(user(req)));
        let connection = findConnection(req);
        const { values, credentials, activate } = validateConnection(req, connection);
        connection = updateConnection(connection, values, credentials);
        if (activate === true) connection = activateConnection(connection);
        if (activate === false) connection = deactivateConnection(connection);
        one(res, connectionOut(connection));
    };
    r.put('api.v1.crm-connections.update', '/crm-connections/:connection', updateConnectionHandler);
    r.patch('api.v1.crm-connections.update', '/crm-connections/:connection', updateConnectionHandler);
    r.delete('api.v1.crm-connections.destroy', '/crm-connections/:connection', (req: Request, res: Response) => {
        authorize(canManageConnections(user(req)));
        db().run('DELETE FROM crm_connections WHERE id = ?', [findConnection(req).id]);
        res.status(204).end();
    });
    r.post('api.v1.crm-connections.activate', '/crm-connections/:connection/activate', (req: Request, res: Response) => {
        authorize(canManageConnections(user(req)));
        one(res, connectionOut(activateConnection(findConnection(req))));
    });
    r.post('api.v1.crm-connections.test', '/crm-connections/:connection/test', async (req: Request, res: Response) => {
        authorize(canManageConnections(user(req)));
        const result = await testConnection(findConnection(req));
        one(
            res,
            { successful: result.successful, message: result.message, available_records: result.availableRecords ?? null },
            result.successful ? 200 : 422,
        );
    });

    /* imports */

    const importThrottle = throttle(30, (req) => `imports:${req.ctx.user?.id}`);
    r.get('api.v1.imports.index', '/imports', (req: Request, res: Response) => {
        res.json(apiCollection(paginate(importQuery(req, company(req).id), req, perPage(req), (rows: Row[]) => importResources(rows))));
    });
    r.post('api.v1.imports.store', '/imports', importThrottle, upload.single('file'), async (req: Request, res: Response) => {
        const { provider, sourceType } = validateImport(req, req.file, config.uploadMaxKb);
        one(res, importResource(await importFromFile(company(req), user(req), provider, req.file!, sourceType)), 202);
    });
    r.post('api.v1.imports.api', '/imports/api', importThrottle, async (req: Request, res: Response) => {
        one(res, importResource(await importFromApi(company(req), user(req))), 202);
    });
    r.get('api.v1.imports.show', '/imports/:import', (req: Request, res: Response) => {
        one(res, importResource(findInCompany('data_imports', param(req, 'import'), req), { user: true, connection: true }));
    });
    r.get('api.v1.imports.rows', '/imports/:import/rows', (req: Request, res: Response) => {
        const imp = findInCompany('data_imports', param(req, 'import'), req);
        const outcome = req.query.outcome;
        if (outcome !== undefined && outcome !== '' && !['created', 'updated', 'rejected'].includes(String(outcome))) {
            throw ValidationError.withMessages({ outcome: 'The selected outcome is invalid.' });
        }
        const query = new Query('data_import_rows').where('data_import_id = ?', [imp.id]).orderBy('row_number');
        if (outcome) query.where('outcome = ?', [String(outcome)]);
        res.json(apiCollection(paginate(query, req, perPage(req, 50), importRowResources)));
    });

    return r;
}
