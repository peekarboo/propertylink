import type { Request } from 'express';
import { LETTINGS_STATUSES, SALES_STATUSES } from '../domain/enums.js';
import { addressSearch } from '../services/addresses.js';
import { filters, Query, sort } from './query.js';

/**
 * The listing queries behind the data tables and the API's index endpoints:
 * filters, search and whitelisted sorting, always scoped to one company.
 */

const list = (value: unknown): string[] => (Array.isArray(value) ? value.map(String) : typeof value === 'string' && value !== '' ? [value] : []);
const q = (req: Request, key: string): string | undefined =>
    typeof req.query[key] === 'string' && req.query[key] !== '' ? (req.query[key] as string) : undefined;

export const PROPERTY_FILTERS = [
    'search',
    'status',
    'property_type',
    'tenure',
    'source_provider',
    'market',
    'min_bedrooms',
    'max_bedrooms',
    'min_price',
    'max_price',
    'address',
];

export function propertyQuery(req: Request, companyId: number): Query {
    const query = new Query('properties', 'properties.*').select(
        '(SELECT COUNT(*) FROM ownerships o WHERE o.property_id = properties.id) AS ownerships_count',
    );
    query.where('properties.company_id = ?', [companyId]);
    const search = q(req, 'search');
    if (search) {
        const address = addressSearch(search, 'a');
        query.where(
            `properties.external_reference LIKE ? OR properties.public_id = ?${address ? ` OR EXISTS (SELECT 1 FROM addresses a WHERE a.id = properties.address_id AND ${address.sql})` : ''}`,
            [`%${search}%`, search, ...(address?.params ?? [])],
        );
    }
    const statuses = list(req.query.status);
    if (statuses.length) query.whereIn('properties.status', statuses);
    const types = list(req.query.property_type);
    if (types.length) query.whereIn('properties.property_type', types);
    query.when(q(req, 'tenure'), (qq, v) => qq.where('properties.tenure = ?', [v]));
    query.when(q(req, 'source_provider'), (qq, v) =>
        v === 'manual' ? qq.where('properties.source_provider IS NULL') : qq.where('properties.source_provider = ?', [v]),
    );
    query.when(q(req, 'market'), (qq, v) => qq.whereIn('properties.status', v === 'sales' ? SALES_STATUSES : LETTINGS_STATUSES));
    query.when(q(req, 'min_bedrooms'), (qq, v) => qq.where('properties.bedrooms >= ?', [Number.parseInt(v, 10) || 0]));
    query.when(q(req, 'max_bedrooms'), (qq, v) => qq.where('properties.bedrooms <= ?', [Number.parseInt(v, 10) || 0]));
    query.when(q(req, 'min_price'), (qq, v) => qq.where('properties.asking_price >= ?', [Number.parseInt(v, 10) || 0]));
    query.when(q(req, 'max_price'), (qq, v) => qq.where('properties.asking_price <= ?', [Number.parseInt(v, 10) || 0]));
    query.when(q(req, 'address'), (qq, v) =>
        qq.where('properties.address_id = (SELECT id FROM addresses WHERE public_id = ? AND company_id = ?)', [v, companyId]),
    );
    sort(
        query,
        req,
        {
            created_at: 'properties.created_at',
            updated_at: 'properties.updated_at',
            asking_price: 'properties.asking_price',
            rental_price: 'properties.rental_price',
            bedrooms: 'properties.bedrooms',
            status: 'properties.status',
            external_reference: 'properties.external_reference',
            postcode: '(SELECT postcode_normalised FROM addresses WHERE addresses.id = properties.address_id)',
            town: '(SELECT town FROM addresses WHERE addresses.id = properties.address_id)',
        },
        'created_at',
        'desc',
        'properties.id',
    );
    return query;
}

export const propertyFilters = (req: Request) => filters(req, PROPERTY_FILTERS);

export function addressQuery(req: Request, companyId: number): Query {
    const query = new Query('addresses').select('(SELECT COUNT(*) FROM properties p WHERE p.address_id = addresses.id) AS properties_count');
    query.where('addresses.company_id = ?', [companyId]);
    const search = addressSearch(q(req, 'search'));
    if (search) query.where(search.sql, search.params);
    query.when(q(req, 'town'), (qq, v) => qq.where('addresses.town = ?', [v]));
    if (q(req, 'has_uprn') === 'yes') query.where('addresses.uprn IS NOT NULL');
    if (q(req, 'has_uprn') === 'no') query.where('addresses.uprn IS NULL');
    if (q(req, 'listings') === 'multiple') query.where('(SELECT COUNT(*) FROM properties p WHERE p.address_id = addresses.id) > 1');
    sort(
        query,
        req,
        {
            postcode: 'addresses.postcode_normalised',
            town: 'addresses.town',
            street: 'addresses.street',
            listings: 'properties_count',
            created_at: 'addresses.created_at',
        },
        'postcode',
        'asc',
        'addresses.id',
    );
    return query;
}

export const addressFilters = (req: Request) => filters(req, ['search', 'town', 'has_uprn', 'listings']);

export const OWNER_FILTERS = ['search', 'owner_type', 'source_provider', 'role'];

/** Owners, optionally forced to a role: vendor, landlord or both. */
export function ownerQuery(req: Request, companyId: number, role: string | null = null): Query {
    const query = new Query('owners')
        .select('(SELECT COUNT(*) FROM ownerships o WHERE o.owner_id = owners.id) AS ownerships_count')
        .select('(SELECT COUNT(*) FROM ownerships o WHERE o.owner_id = owners.id AND o.is_vendor = 1) AS vendor_count')
        .select('(SELECT COUNT(*) FROM ownerships o WHERE o.owner_id = owners.id AND o.is_landlord = 1) AS landlord_count');
    query.where('owners.company_id = ?', [companyId]);
    const search = q(req, 'search');
    if (search) {
        const like = `%${search}%`;
        query.where(
            'owners.display_name LIKE ? OR owners.email LIKE ? OR owners.phone LIKE ? OR owners.mobile LIKE ? OR owners.external_reference LIKE ?',
            [like, like, like, like, like],
        );
    }
    query.when(q(req, 'owner_type'), (qq, v) => qq.where('owners.owner_type = ?', [v]));
    query.when(q(req, 'source_provider'), (qq, v) =>
        v === 'manual' ? qq.where('owners.source_provider IS NULL') : qq.where('owners.source_provider = ?', [v]),
    );
    const vendors = 'EXISTS (SELECT 1 FROM ownerships o WHERE o.owner_id = owners.id AND o.is_vendor = 1)';
    const landlords = 'EXISTS (SELECT 1 FROM ownerships o WHERE o.owner_id = owners.id AND o.is_landlord = 1)';
    const effectiveRole = role ?? q(req, 'role');
    if (effectiveRole === 'vendor') query.where(vendors);
    if (effectiveRole === 'landlord') query.where(landlords);
    if (effectiveRole === 'both') query.where(vendors).where(landlords);
    sort(
        query,
        req,
        { display_name: 'owners.display_name', created_at: 'owners.created_at', email: 'owners.email', properties: 'ownerships_count' },
        'display_name',
        'asc',
        'owners.id',
    );
    return query;
}

export const ownerFilters = (req: Request) => filters(req, OWNER_FILTERS);

export const ACTIVITY_FILTERS = ['event_type', 'source', 'from', 'to', 'property'];

export function activityQuery(req: Request, companyId: number, propertyId: number | null = null): Query {
    const query = new Query('property_activities').where('property_activities.company_id = ?', [companyId]);
    if (propertyId !== null) query.where('property_activities.property_id = ?', [propertyId]);
    const types = list(req.query.event_type);
    if (types.length) query.whereIn('property_activities.event_type', types);
    query.when(q(req, 'source'), (qq, v) => qq.where('property_activities.source = ?', [v]));
    query.when(q(req, 'from'), (qq, v) => qq.where('property_activities.event_date >= ?', [v]));
    query.when(q(req, 'to'), (qq, v) => qq.where('property_activities.event_date <= ?', [`${v} 23:59:59`]));
    query.when(q(req, 'property'), (qq, v) =>
        qq.where('property_activities.property_id = (SELECT id FROM properties WHERE public_id = ? AND company_id = ?)', [v, companyId]),
    );
    sort(
        query,
        req,
        { event_date: 'property_activities.event_date', event_type: 'property_activities.event_type', created_at: 'property_activities.created_at' },
        'event_date',
        'desc',
        'property_activities.id',
    );
    return query;
}

export const activityFilters = (req: Request) => filters(req, ACTIVITY_FILTERS);

export function importQuery(req: Request, companyId: number): Query {
    const query = new Query('data_imports').where('data_imports.company_id = ?', [companyId]);
    query.when(q(req, 'provider'), (qq, v) => qq.where('data_imports.provider = ?', [v]));
    query.when(q(req, 'source_type'), (qq, v) => qq.where('data_imports.source_type = ?', [v]));
    query.when(q(req, 'status'), (qq, v) => qq.where('data_imports.status = ?', [v]));
    query.when(q(req, 'search'), (qq, v) => qq.where('data_imports.original_filename LIKE ?', [`%${v}%`]));
    sort(
        query,
        req,
        { created_at: 'data_imports.created_at', total_records: 'data_imports.total_records', rejected_count: 'data_imports.rejected_count' },
        'created_at',
        'desc',
        'data_imports.id',
    );
    return query;
}

export const importFilters = (req: Request) => filters(req, ['provider', 'source_type', 'status', 'search']);

/** Companies visible to the user: all for platform administrators, otherwise their own. */
export function companyQuery(req: Request, user: { id: number; company_id: number | null; is_platform_admin: number }): Query {
    const query = new Query('companies')
        .select('(SELECT COUNT(*) FROM users u WHERE u.company_id = companies.id) AS users_count')
        .select('(SELECT COUNT(*) FROM properties p WHERE p.company_id = companies.id) AS properties_count')
        .select('(SELECT COUNT(*) FROM owners o WHERE o.company_id = companies.id) AS owners_count');
    if (!user.is_platform_admin) query.where('companies.id = ?', [user.company_id]);
    const search = q(req, 'search');
    if (search)
        query.where('companies.name LIKE ? OR companies.email LIKE ? OR companies.town LIKE ?', [`%${search}%`, `%${search}%`, `%${search}%`]);
    const status = q(req, 'status');
    if (status) query.where('companies.is_active = ?', [status === 'active' ? 1 : 0]);
    sort(query, req, { name: 'companies.name', created_at: 'companies.created_at', properties: 'properties_count' }, 'name', 'asc', 'companies.id');
    return query;
}
