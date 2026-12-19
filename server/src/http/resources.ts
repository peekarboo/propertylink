import { db, iso, placeholders, type Row } from '../db/database.js';
import {
    ACTIVITY_TYPES,
    IMPORT_SOURCE_TYPES,
    IMPORT_STATUSES,
    isFinished,
    PROPERTY_STATUSES,
    PROPERTY_TYPES,
    providerLabel,
    TENURES,
    type ActivityType,
    type ImportSourceType,
    type ImportStatus,
    type PropertyStatus,
    type PropertyType,
    type Tenure,
} from '../domain/enums.js';
import { addressLines, singleLine } from '../services/addresses.js';
import { maskedCredentials, roles } from '../services/records.js';

/**
 * JSON representations of records, shared by the web pages and the API.
 * Internal ids never appear: records are identified by their public ULID.
 */

const json = (value: string | null | undefined, fallback: unknown = null) => (value ? JSON.parse(value) : fallback);
const date = (value: string | null | undefined) => (value ? value.slice(0, 10) : null);

/** Load rows by internal id into a map (to attach relations without N+1 queries). */
export function byId(table: string, ids: (number | null | undefined)[]): Map<number, Row> {
    const unique = [...new Set(ids.filter((id): id is number => typeof id === 'number'))];
    if (!unique.length) return new Map();
    return new Map(
        db()
            .all(`SELECT * FROM ${table} WHERE id IN (${placeholders(unique.length)})`, unique)
            .map((row) => [row.id, row]),
    );
}

export function companyResource(company: Row, extra: Record<string, unknown> = {}) {
    return {
        id: company.public_id,
        name: company.name,
        slug: company.slug,
        contact_name: company.contact_name,
        email: company.email,
        phone: company.phone,
        website: company.website,
        address_line_1: company.address_line_1,
        address_line_2: company.address_line_2,
        town: company.town,
        postcode: company.postcode,
        is_active: !!company.is_active,
        ...extra,
        created_at: iso(company.created_at),
        updated_at: iso(company.updated_at),
    };
}

export function connectionResource(connection: Row, extra: Record<string, unknown> = {}) {
    return {
        id: connection.public_id,
        provider: connection.provider,
        provider_label: providerLabel(connection.provider),
        name: connection.name,
        base_url: connection.base_url,
        account_reference: connection.account_reference,
        // Secrets are never returned, only masked values.
        credentials: maskedCredentials(connection),
        is_active: !!connection.is_active,
        last_test_status: connection.last_test_status,
        last_test_message: connection.last_test_message,
        last_tested_at: iso(connection.last_tested_at),
        last_synced_at: iso(connection.last_synced_at),
        ...extra,
        created_at: iso(connection.created_at),
        updated_at: iso(connection.updated_at),
    };
}

export function addressResource(address: Row, extra: Record<string, unknown> = {}) {
    return {
        id: address.public_id,
        flat_number: address.flat_number,
        building_name: address.building_name,
        building_number: address.building_number,
        street: address.street,
        address_line_1: address.address_line_1,
        address_line_2: address.address_line_2,
        address_line_3: address.address_line_3,
        locality: address.locality,
        town: address.town,
        county: address.county,
        postcode: address.postcode,
        uprn: address.uprn,
        country: address.country,
        single_line: singleLine(address),
        lines: addressLines(address),
        ...(address.properties_count !== undefined ? { properties_count: address.properties_count } : {}),
        ...extra,
        created_at: iso(address.created_at),
        updated_at: iso(address.updated_at),
    };
}

export function propertyResource(property: Row, extra: Record<string, unknown> = {}) {
    return {
        id: property.public_id,
        external_reference: property.external_reference,
        source_provider: property.source_provider,
        source_provider_label: providerLabel(property.source_provider) ?? 'Manual',
        property_type: property.property_type,
        property_type_label: property.property_type ? PROPERTY_TYPES[property.property_type as PropertyType] : null,
        bedrooms: property.bedrooms,
        bathrooms: property.bathrooms,
        tenure: property.tenure,
        tenure_label: property.tenure ? TENURES[property.tenure as Tenure] : null,
        asking_price: property.asking_price,
        rental_price: property.rental_price,
        rent_frequency: property.rent_frequency,
        status: property.status,
        status_label: PROPERTY_STATUSES[property.status as PropertyStatus] ?? null,
        external_status: property.external_status,
        summary: property.summary,
        listed_at: iso(property.listed_at),
        external_created_at: iso(property.external_created_at),
        external_updated_at: iso(property.external_updated_at),
        ...(property.ownerships_count !== undefined ? { owners_count: property.ownerships_count } : {}),
        ...extra,
        created_at: iso(property.created_at),
        updated_at: iso(property.updated_at),
    };
}

/** Properties with their address attached. */
export function propertiesWithAddress(properties: Row[]) {
    const addresses = byId(
        'addresses',
        properties.map((p) => p.address_id),
    );
    return properties.map((p) =>
        propertyResource(p, { address: addresses.has(p.address_id) ? addressResource(addresses.get(p.address_id)!) : null }),
    );
}

export function ownerResource(owner: Row, extra: Record<string, unknown> = {}) {
    return {
        id: owner.public_id,
        external_reference: owner.external_reference,
        source_provider: owner.source_provider,
        source_provider_label: providerLabel(owner.source_provider) ?? 'Manual',
        owner_type: owner.owner_type,
        title: owner.title,
        first_name: owner.first_name,
        last_name: owner.last_name,
        organisation_name: owner.organisation_name,
        display_name: owner.display_name,
        email: owner.email,
        phone: owner.phone,
        mobile: owner.mobile,
        correspondence_address: owner.correspondence_address,
        correspondence_postcode: owner.correspondence_postcode,
        notes: owner.notes,
        ...(owner.ownerships_count !== undefined ? { properties_count: owner.ownerships_count } : {}),
        ...(owner.vendor_count !== undefined ? { vendor_count: Number(owner.vendor_count) } : {}),
        ...(owner.landlord_count !== undefined ? { landlord_count: Number(owner.landlord_count) } : {}),
        ...extra,
        created_at: iso(owner.created_at),
        updated_at: iso(owner.updated_at),
    };
}

/** Ownerships, optionally with their owner and / or property (and its address) attached. */
export function ownershipResources(ownerships: Row[], include: { owner?: boolean; property?: boolean } = {}) {
    const owners = include.owner
        ? byId(
              'owners',
              ownerships.map((o) => o.owner_id),
          )
        : new Map();
    const properties = include.property
        ? byId(
              'properties',
              ownerships.map((o) => o.property_id),
          )
        : new Map();
    const addresses = include.property
        ? byId(
              'addresses',
              [...properties.values()].map((p) => p.address_id),
          )
        : new Map();
    return ownerships.map((o) => {
        const owner = owners.get(o.owner_id);
        const property = properties.get(o.property_id);
        return {
            id: o.public_id,
            roles: roles(o),
            is_vendor: !!o.is_vendor,
            is_landlord: !!o.is_landlord,
            is_primary_contact: !!o.is_primary_contact,
            ownership_share: o.ownership_share !== null ? Number(o.ownership_share) : null,
            started_at: date(o.started_at),
            ended_at: date(o.ended_at),
            source_provider: o.source_provider,
            ...(include.owner && owner
                ? {
                      owner: {
                          id: owner.public_id,
                          display_name: owner.display_name,
                          owner_type: owner.owner_type,
                          email: owner.email,
                          phone: owner.phone ?? owner.mobile,
                          external_reference: owner.external_reference,
                      },
                  }
                : {}),
            ...(include.property && property
                ? {
                      property: {
                          id: property.public_id,
                          external_reference: property.external_reference,
                          status: property.status,
                          status_label: PROPERTY_STATUSES[property.status as PropertyStatus] ?? null,
                          property_type_label: property.property_type ? PROPERTY_TYPES[property.property_type as PropertyType] : null,
                          asking_price: property.asking_price,
                          rental_price: property.rental_price,
                          rent_frequency: property.rent_frequency,
                          address: singleLine(addresses.get(property.address_id)),
                      },
                  }
                : {}),
            created_at: iso(o.created_at),
        };
    });
}

export function activityResources(activities: Row[], include: { property?: boolean; user?: boolean } = {}) {
    const properties = include.property
        ? byId(
              'properties',
              activities.map((a) => a.property_id),
          )
        : new Map();
    const addresses = include.property
        ? byId(
              'addresses',
              [...properties.values()].map((p) => p.address_id),
          )
        : new Map();
    const users = include.user
        ? byId(
              'users',
              activities.map((a) => a.user_id),
          )
        : new Map();
    return activities.map((a) => {
        const property = properties.get(a.property_id);
        const source = String(a.source ?? '');
        return {
            id: a.public_id,
            event_type: a.event_type,
            event_label: ACTIVITY_TYPES[a.event_type as ActivityType] ?? a.event_type,
            event_date: iso(a.event_date),
            source,
            source_label: providerLabel(source) ?? source.charAt(0).toUpperCase() + source.slice(1),
            description: a.description,
            metadata: json(a.metadata, {}),
            ...(include.property && property
                ? {
                      property: {
                          id: property.public_id,
                          external_reference: property.external_reference,
                          address: singleLine(addresses.get(property.address_id)),
                      },
                  }
                : {}),
            ...(include.user ? { user: users.has(a.user_id) ? { name: users.get(a.user_id)!.name } : null } : {}),
            created_at: iso(a.created_at),
        };
    });
}

export function importResources(imports: Row[], include: { user?: boolean; connection?: boolean } = {}) {
    const users = include.user
        ? byId(
              'users',
              imports.map((i) => i.user_id),
          )
        : new Map();
    const connections = include.connection
        ? byId(
              'crm_connections',
              imports.map((i) => i.crm_connection_id),
          )
        : new Map();
    return imports.map((i) => ({
        id: i.public_id,
        provider: i.provider,
        provider_label: providerLabel(i.provider),
        source_type: i.source_type,
        source_type_label: IMPORT_SOURCE_TYPES[i.source_type as ImportSourceType],
        original_filename: i.original_filename,
        status: i.status,
        status_label: IMPORT_STATUSES[i.status as ImportStatus],
        is_finished: isFinished(i.status),
        total_records: i.total_records,
        created_count: i.created_count,
        updated_count: i.updated_count,
        rejected_count: i.rejected_count,
        unchanged_count: i.unchanged_count,
        summary: json(i.summary, {}),
        error_message: i.error_message,
        ...(include.user ? { user: users.has(i.user_id) ? { name: users.get(i.user_id)!.name } : null } : {}),
        ...(include.connection
            ? {
                  crm_connection: connections.has(i.crm_connection_id)
                      ? { id: connections.get(i.crm_connection_id)!.public_id, name: connections.get(i.crm_connection_id)!.name }
                      : null,
              }
            : {}),
        started_at: iso(i.started_at),
        finished_at: iso(i.finished_at),
        created_at: iso(i.created_at),
    }));
}

export const importResource = (imp: Row, include: { user?: boolean; connection?: boolean } = {}) => importResources([imp], include)[0];

export function importRowResources(rows: Row[]) {
    const properties = byId(
        'properties',
        rows.map((r) => r.property_id),
    );
    return rows.map((r) => ({
        row_number: r.row_number,
        external_reference: r.external_reference,
        outcome: r.outcome,
        errors: json(r.errors, []),
        payload: json(r.payload),
        property_id: properties.get(r.property_id)?.public_id ?? null,
    }));
}

/** A property with its address, owners, source connection and source import (the detail page and API show). */
export function propertyDetail(property: Row) {
    const address = db().get('SELECT * FROM addresses WHERE id = ?', [property.address_id]);
    const ownerships = db().all('SELECT * FROM ownerships WHERE property_id = ? ORDER BY is_primary_contact DESC, id', [property.id]);
    const connection = property.crm_connection_id
        ? db().get('SELECT public_id, name FROM crm_connections WHERE id = ?', [property.crm_connection_id])
        : undefined;
    const source = property.source_import_id ? db().get('SELECT * FROM data_imports WHERE id = ?', [property.source_import_id]) : undefined;
    return propertyResource(property, {
        address: address ? addressResource(address) : null,
        owners: ownershipResources(ownerships, { owner: true }),
        crm_connection: connection ? { id: connection.public_id, name: connection.name } : null,
        source_import: source
            ? {
                  id: source.public_id,
                  source_type: source.source_type,
                  original_filename: source.original_filename,
                  created_at: iso(source.created_at),
              }
            : null,
    });
}

export function userResource(user: Row) {
    return {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        is_platform_admin: !!user.is_platform_admin,
        company_id: user.company_id,
    };
}
