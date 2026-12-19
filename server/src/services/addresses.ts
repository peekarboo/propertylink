import { ADDRESS_FIELDS, type AddressRecord } from '../crm/types.js';
import { db, now, type Row } from '../db/database.js';
import { ulid } from '../domain/ids.js';
import { formatPostcode, normalisePostcode } from '../domain/postcode.js';

export type AddressInput = Partial<Record<keyof AddressRecord | 'country', string | null>>;

/**
 * An exact (non-fuzzy) key used to recognise the same address when a CRM does not
 * supply a UPRN: normalised postcode plus the unit and building identifiers.
 */
export function matchKeyFor(attributes: AddressInput): string | null {
    const postcode = normalisePostcode(attributes.postcode);
    if (!postcode) return null;
    const hasBuilding = !!(attributes.building_number || attributes.building_name);
    const parts = [
        postcode,
        attributes.flat_number,
        attributes.building_number,
        attributes.building_name,
        hasBuilding ? null : (attributes.street ?? attributes.address_line_1 ?? null),
    ];
    return parts
        .map((part) =>
            String(part ?? '')
                .replace(/^(flat|apartment|apt|unit)\s*/i, '')
                .toLowerCase()
                .replace(/[^a-z0-9]/g, ''),
        )
        .join('|');
}

/**
 * The company's existing record for the same physical address: by UPRN, or failing
 * that by exact match key (only against addresses without a conflicting UPRN).
 */
export function findMatchingAddress(companyId: number, attributes: AddressInput): Row | undefined {
    const uprn = attributes.uprn || null;
    if (uprn) {
        const byUprn = db().get('SELECT * FROM addresses WHERE company_id = ? AND uprn = ?', [companyId, uprn]);
        if (byUprn) return byUprn;
    }
    const key = matchKeyFor(attributes);
    if (!key) return undefined;
    return uprn
        ? db().get('SELECT * FROM addresses WHERE company_id = ? AND match_key = ? AND (uprn IS NULL OR uprn = ?) ORDER BY id LIMIT 1', [
              companyId,
              key,
              uprn,
          ])
        : db().get('SELECT * FROM addresses WHERE company_id = ? AND match_key = ? ORDER BY id LIMIT 1', [companyId, key]);
}

function derived(attributes: AddressInput) {
    const postcode = formatPostcode(attributes.postcode);
    return { postcode, postcode_normalised: normalisePostcode(postcode), match_key: matchKeyFor({ ...attributes, postcode }) };
}

function pickFields(input: AddressInput): AddressInput {
    const values: AddressInput = {};
    for (const key of [...ADDRESS_FIELDS, 'country'] as const) if (key in input) values[key] = input[key] === '' ? null : (input[key] ?? null);
    return values;
}

export function createAddress(companyId: number, input: AddressInput): Row {
    const attributes = pickFields(input);
    const id = db().insert('addresses', {
        public_id: ulid(),
        company_id: companyId,
        ...attributes,
        country: attributes.country ?? 'GB',
        ...derived(attributes),
        created_at: now(),
        updated_at: now(),
    });
    return db().get('SELECT * FROM addresses WHERE id = ?', [id])!;
}

export function updateAddress(address: Row, input: AddressInput): Row {
    const attributes: Record<string, any> = { ...address, ...pickFields(input) };
    const changes: Record<string, string | null> = {};
    for (const key of [...ADDRESS_FIELDS, 'country']) changes[key] = attributes[key] ?? null;
    db().update('addresses', address.id, { ...changes, ...derived(attributes), updated_at: now() });
    return db().get('SELECT * FROM addresses WHERE id = ?', [address.id])!;
}

/** The address as display lines, without blanks or repeats. */
export function addressLines(address: Row): string[] {
    const premise = [address.building_number, address.street].filter(Boolean).join(' ').trim();
    const flat = address.flat_number ? (/^\d/.test(address.flat_number) ? `Flat ${address.flat_number}` : address.flat_number) : null;
    const lines = [
        flat,
        address.building_name,
        premise || null,
        address.address_line_1,
        address.address_line_2,
        address.address_line_3,
        address.locality,
        address.town,
        address.county,
        address.postcode,
    ].filter((line): line is string => !!line);
    return [...new Set(lines)];
}

export const singleLine = (address: Row | undefined | null): string | null => (address ? addressLines(address).join(', ') : null);

/** SQL condition for the address search box, with its parameters. */
export function addressSearch(term: string | undefined, alias = 'addresses'): { sql: string; params: string[] } | null {
    const value = String(term ?? '').trim();
    if (!value) return null;
    const like = `%${value}%`;
    const conditions = [
        `${alias}.street LIKE ?`,
        `${alias}.building_name LIKE ?`,
        `${alias}.building_number = ?`,
        `${alias}.flat_number LIKE ?`,
        `${alias}.address_line_1 LIKE ?`,
        `${alias}.town LIKE ?`,
        `${alias}.uprn = ?`,
    ];
    const params = [like, like, value, like, like, like, value];
    const postcode = normalisePostcode(value);
    if (postcode) {
        conditions.push(`${alias}.postcode_normalised LIKE ?`);
        params.push(`${postcode}%`);
    }
    return { sql: `(${conditions.join(' OR ')})`, params };
}
