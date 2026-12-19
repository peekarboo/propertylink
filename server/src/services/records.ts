import { db, now, type Row, type Value } from '../db/database.js';
import { decrypt, encrypt } from '../domain/crypto.js';
import type { OwnerType } from '../domain/enums.js';
import { ulid } from '../domain/ids.js';
import { recordPropertyChanges, recordPropertyCreated, recordRoles, type ActivityOrigin } from './activity.js';
import { createAddress, findMatchingAddress, updateAddress, type AddressInput } from './addresses.js';

/* ------------------------------------------------------------------ properties */

export const PROPERTY_FIELDS = [
    'external_reference', 'source_provider', 'property_type', 'bedrooms', 'bathrooms', 'tenure', 'asking_price',
    'rental_price', 'rent_frequency', 'status', 'external_status', 'summary', 'listed_at', 'external_created_at', 'external_updated_at',
] as const; // prettier-ignore

/** Insert a property row and record its creation activity. */
export function insertProperty(values: Record<string, Value>, origin: ActivityOrigin): Row {
    const id = db().insert('properties', { public_id: ulid(), created_at: now(), updated_at: now(), ...values });
    const property = db().get('SELECT * FROM properties WHERE id = ?', [id])!;
    recordPropertyCreated(property, origin);
    return property;
}

/** Update a property row and record price / status change activity. */
export function updateProperty(property: Row, values: Record<string, Value>, origin: ActivityOrigin): Row {
    db().update('properties', property.id, { ...values, updated_at: now() });
    const after = db().get('SELECT * FROM properties WHERE id = ?', [property.id])!;
    recordPropertyChanges(property, after, origin);
    return after;
}

export interface SavePropertyInput {
    address_id?: string | null;
    address?: AddressInput;
    [key: string]: unknown;
}

/**
 * Create or update a listing from validated input, attaching it to an existing address
 * or creating / updating the address as needed.
 */
export function saveProperty(companyId: number, data: SavePropertyInput, origin: ActivityOrigin, property: Row | null = null): Row {
    return db().transaction(() => {
        let addressId: number | null = property?.address_id ?? null;
        if (data.address_id) {
            const address = db().get('SELECT id FROM addresses WHERE company_id = ? AND public_id = ?', [companyId, data.address_id]);
            if (!address) throw new Error('Address not found.');
            addressId = address.id;
        } else if (data.address && typeof data.address === 'object') {
            if (property) {
                // Editing a listing's address edits that physical address record.
                const current = db().get('SELECT * FROM addresses WHERE id = ?', [property.address_id])!;
                updateAddress(current, data.address);
            } else {
                // A new listing at a known address joins that address's listing history.
                addressId = (findMatchingAddress(companyId, data.address) ?? createAddress(companyId, data.address)).id;
            }
        }
        const values: Record<string, Value> = {};
        for (const field of PROPERTY_FIELDS) if (field in data) values[field] = data[field] as Value;
        if (property) {
            return updateProperty(property, { ...values, address_id: addressId }, origin);
        }
        return insertProperty({ ...values, company_id: companyId, address_id: addressId }, origin);
    });
}

/* ------------------------------------------------------------------ owners */

export const OWNER_FIELDS = [
    'owner_type', 'title', 'first_name', 'last_name', 'organisation_name', 'email', 'phone', 'mobile',
    'correspondence_address', 'correspondence_postcode', 'notes', 'source_provider', 'external_reference',
] as const; // prettier-ignore

export function ownerDisplayName(owner: {
    owner_type?: OwnerType | string | null;
    organisation_name?: string | null;
    title?: string | null;
    first_name?: string | null;
    last_name?: string | null;
}): string {
    if (owner.owner_type === 'organisation') return owner.organisation_name || 'Unnamed organisation';
    return [owner.title, owner.first_name, owner.last_name].filter(Boolean).join(' ').trim() || owner.organisation_name || 'Unnamed owner';
}

export function createOwner(companyId: number, values: Record<string, Value>): Row {
    const merged = { owner_type: 'individual', ...values };
    const id = db().insert('owners', {
        public_id: ulid(),
        company_id: companyId,
        ...merged,
        display_name: ownerDisplayName(merged as Record<string, string>),
        created_at: now(),
        updated_at: now(),
    });
    return db().get('SELECT * FROM owners WHERE id = ?', [id])!;
}

export function updateOwner(owner: Row, values: Record<string, Value>): Row {
    const merged = { ...owner, ...values };
    db().update('owners', owner.id, { ...values, display_name: ownerDisplayName(merged), updated_at: now() });
    return db().get('SELECT * FROM owners WHERE id = ?', [owner.id])!;
}

/* ------------------------------------------------------------------ ownerships */

export function createOwnership(companyId: number, values: Record<string, Value>, origin: ActivityOrigin): Row {
    const id = db().insert('ownerships', {
        public_id: ulid(),
        company_id: companyId,
        is_vendor: false,
        is_landlord: false,
        is_primary_contact: false,
        ...values,
        created_at: now(),
        updated_at: now(),
    });
    const ownership = db().get('SELECT * FROM ownerships WHERE id = ?', [id])!;
    recordRoles(ownership, !!ownership.is_vendor, !!ownership.is_landlord, origin);
    return ownership;
}

/** Update an ownership; a role that is newly gained is recorded as activity. */
export function updateOwnership(ownership: Row, values: Record<string, Value>, origin: ActivityOrigin): Row {
    db().update('ownerships', ownership.id, { ...values, updated_at: now() });
    const after = db().get('SELECT * FROM ownerships WHERE id = ?', [ownership.id])!;
    recordRoles(after, !ownership.is_vendor && !!after.is_vendor, !ownership.is_landlord && !!after.is_landlord, origin);
    return after;
}

export const roles = (ownership: Row): string[] =>
    [ownership.is_vendor ? 'vendor' : null, ownership.is_landlord ? 'landlord' : null].filter((r): r is string => !!r);

/* ------------------------------------------------------------------ CRM connections */

/**
 * Decrypted credentials. If they cannot be decrypted (APP_KEY changed since they were
 * saved) the connection behaves as if it had none, so it can be re-entered.
 */
export function connectionCredentials(connection: Row): Record<string, string> {
    try {
        return decrypt<Record<string, string>>(connection.credentials) ?? {};
    } catch {
        console.warn(`Credentials for CRM connection ${connection.public_id} cannot be decrypted with the current APP_KEY; re-enter them.`);
        return {};
    }
}

/** Credential values with secrets masked, safe to send to the browser. */
export function maskedCredentials(connection: Row): Record<string, string> {
    return Object.fromEntries(
        Object.entries(connectionCredentials(connection)).map(([key, value]) => [
            key,
            typeof value === 'string' && value.length > 4 ? '••••••••' + value.slice(-4) : '••••',
        ]),
    );
}

export function createConnection(
    companyId: number,
    values: { provider: string; name: string; base_url?: string | null; account_reference?: string | null; credentials: Record<string, string> },
): Row {
    const id = db().insert('crm_connections', {
        public_id: ulid(),
        company_id: companyId,
        provider: values.provider,
        name: values.name,
        base_url: values.base_url ?? null,
        account_reference: values.account_reference ?? null,
        credentials: encrypt(values.credentials),
        is_active: false,
        active_slot: null,
        created_at: now(),
        updated_at: now(),
    });
    return db().get('SELECT * FROM crm_connections WHERE id = ?', [id])!;
}

export function updateConnection(connection: Row, values: Record<string, Value>, credentials?: Record<string, string>): Row {
    db().update('crm_connections', connection.id, { ...values, ...(credentials ? { credentials: encrypt(credentials) } : {}), updated_at: now() });
    return db().get('SELECT * FROM crm_connections WHERE id = ?', [connection.id])!;
}

/** Make this the company's only active connection; any other active one is deactivated in the same transaction. */
export function activateConnection(connection: Row): Row {
    db().transaction(() => {
        db().run('UPDATE crm_connections SET is_active = 0, active_slot = NULL, updated_at = ? WHERE company_id = ? AND id != ? AND is_active = 1', [
            now(),
            connection.company_id,
            connection.id,
        ]);
        db().run('UPDATE crm_connections SET is_active = 1, active_slot = 1, updated_at = ? WHERE id = ?', [now(), connection.id]);
    });
    return db().get('SELECT * FROM crm_connections WHERE id = ?', [connection.id])!;
}

export function deactivateConnection(connection: Row): Row {
    db().run('UPDATE crm_connections SET is_active = 0, active_slot = NULL, updated_at = ? WHERE id = ?', [now(), connection.id]);
    return db().get('SELECT * FROM crm_connections WHERE id = ?', [connection.id])!;
}

export function activeConnection(companyId: number): Row | undefined {
    return db().get('SELECT * FROM crm_connections WHERE company_id = ? AND is_active = 1', [companyId]);
}
