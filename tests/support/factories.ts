import { fictionalMobile } from '../../server/src/crm/synthetic/portfolio.js';
import { db, now, toDbDate, type Row } from '../../server/src/db/database.js';
import { hashPassword } from '../../server/src/domain/crypto.js';
import type { UserRole } from '../../server/src/domain/enums.js';
import { ulid } from '../../server/src/domain/ids.js';
import { manual } from '../../server/src/services/activity.js';
import { createAddress } from '../../server/src/services/addresses.js';
import { activateConnection, createConnection, createOwner, createOwnership, insertProperty } from '../../server/src/services/records.js';

/** Test data builders (the equivalent of model factories). All values are synthetic. */

export const PASSWORD = 'password';
let passwordHash: string | null = null;
let sequence = 0;
const next = () => ++sequence;

export function makeCompany(values: Record<string, unknown> = {}): Row {
    const n = next();
    const id = db().insert('companies', {
        public_id: ulid(),
        name: `Test Company ${n}`,
        slug: `test-company-${n}`,
        email: `office${n}@example.com`,
        is_active: 1,
        created_at: now(),
        updated_at: now(),
        ...values,
    });
    return db().get('SELECT * FROM companies WHERE id = ?', [id])!;
}

export function makeUser(company: Row | null = null, role: UserRole = 'member', values: Record<string, unknown> = {}): Row {
    passwordHash ??= hashPassword(PASSWORD);
    const n = next();
    const id = db().insert('users', {
        company_id: company === null ? ('company_id' in values ? null : makeCompany().id) : company.id,
        name: `Test User ${n}`,
        email: `user${n}@example.com`,
        role,
        is_platform_admin: 0,
        password: passwordHash,
        created_at: now(),
        updated_at: now(),
        ...values,
    });
    return db().get('SELECT * FROM users WHERE id = ?', [id])!;
}

export const makeAdmin = (company: Row | null = null) => makeUser(company, 'admin');

export function makePlatformAdmin(): Row {
    return makeUser(null, 'admin', { company_id: null, is_platform_admin: 1 });
}

export function makeAddress(company: Row, values: Record<string, string | null> = {}): Row {
    const n = next();
    return createAddress(company.id, {
        building_number: String((n % 200) + 1),
        street: ['Mill Lane', 'Church Road', 'Station Street', 'Victoria Avenue'][n % 4],
        town: ['Leeds', 'York', 'Bath', 'Bristol'][n % 4],
        county: 'West Yorkshire',
        postcode: `LS${(n % 28) + 1} ${(n % 9) + 1}AB`,
        uprn: String(900000000000 + n),
        ...values,
    });
}

export function makeProperty(company: Row, values: Record<string, unknown> = {}): Row {
    const n = next();
    const address = values.address_id ? null : makeAddress(company);
    return insertProperty(
        {
            company_id: company.id,
            address_id: address?.id,
            property_type: 'semi_detached',
            bedrooms: (n % 5) + 1,
            bathrooms: (n % 3) + 1,
            tenure: 'freehold',
            asking_price: ((n % 800) + 100) * 1000,
            status: 'for_sale',
            listed_at: toDbDate(new Date(Date.now() - 10 * 86_400_000)),
            ...(values as Record<string, string | number | null>),
        },
        manual(),
    );
}

export const makeLettingProperty = (company: Row, values: Record<string, unknown> = {}) =>
    makeProperty(company, { status: 'to_let', asking_price: null, rental_price: 1200, rent_frequency: 'pcm', ...values });

export function makeOwner(company: Row, values: Record<string, unknown> = {}): Row {
    const n = next();
    return createOwner(company.id, {
        owner_type: 'individual',
        title: 'Ms',
        first_name: 'Alex',
        last_name: `Owner${n}`,
        email: `owner${n}@example.com`,
        mobile: fictionalMobile(n),
        ...(values as Record<string, string | null>),
    });
}

export function makeOwnership(property: Row, owner: Row | null = null, values: Record<string, unknown> = {}): Row {
    const company = db().get('SELECT * FROM companies WHERE id = ?', [property.company_id])!;
    return createOwnership(
        company.id,
        {
            property_id: property.id,
            owner_id: (owner ?? makeOwner(company)).id,
            is_vendor: 1,
            is_landlord: 0,
            is_primary_contact: 1,
            ...(values as Record<string, number>),
        },
        manual(),
    );
}

const CREDENTIALS = {
    estateconnect: () => ({ api_key: `ec_sandbox_${ulid().toLowerCase()}` }),
    propertyflow: () => ({ agency_id: '4417', api_key: `pf_test_${ulid().toLowerCase()}` }),
    realtybase: () => ({ username: 'agency.user', password: `rb-sandbox-${ulid().toLowerCase()}` }),
};

export function makeConnection(
    company: Row,
    provider: keyof typeof CREDENTIALS = 'estateconnect',
    options: { active?: boolean; credentials?: Record<string, string>; name?: string } = {},
): Row {
    const connection = createConnection(company.id, {
        provider,
        name: options.name ?? `${provider} sandbox`,
        credentials: options.credentials ?? CREDENTIALS[provider](),
    });
    return options.active ? activateConnection(connection) : connection;
}

export const fresh = (table: string, row: Row): Row => db().get(`SELECT * FROM ${table} WHERE id = ?`, [row.id])!;
export const count = (table: string, where = '1 = 1', params: unknown[] = []): number =>
    Number(db().value(`SELECT COUNT(*) FROM ${table} WHERE ${where}`, params as never));
