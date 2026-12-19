/**
 * The database schema. Every statement is idempotent, so it is applied on start-up.
 *
 * Tenant-owned tables carry company_id. Internal integer ids never leave the server;
 * URLs and the API use the ULID public_id.
 */
export const SCHEMA = `
CREATE TABLE IF NOT EXISTS companies (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    public_id TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL UNIQUE,
    slug TEXT NOT NULL UNIQUE,
    contact_name TEXT,
    email TEXT,
    phone TEXT,
    website TEXT,
    address_line_1 TEXT,
    address_line_2 TEXT,
    town TEXT,
    postcode TEXT,
    is_active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT,
    updated_at TEXT
);

CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    company_id INTEGER REFERENCES companies(id) ON DELETE SET NULL,
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    role TEXT NOT NULL DEFAULT 'member',
    is_platform_admin INTEGER NOT NULL DEFAULT 0,
    password TEXT NOT NULL,
    created_at TEXT,
    updated_at TEXT
);

CREATE TABLE IF NOT EXISTS sessions (
    id TEXT PRIMARY KEY,
    user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
    payload TEXT NOT NULL,
    last_activity INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS sessions_last_activity ON sessions(last_activity);

CREATE TABLE IF NOT EXISTS password_reset_tokens (
    email TEXT PRIMARY KEY,
    token TEXT NOT NULL,
    created_at TEXT
);

CREATE TABLE IF NOT EXISTS personal_access_tokens (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    token TEXT NOT NULL UNIQUE,
    last_used_at TEXT,
    created_at TEXT,
    updated_at TEXT
);

CREATE TABLE IF NOT EXISTS crm_connections (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    public_id TEXT NOT NULL UNIQUE,
    company_id INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
    provider TEXT NOT NULL,
    name TEXT NOT NULL,
    base_url TEXT,
    account_reference TEXT,
    credentials TEXT,
    is_active INTEGER NOT NULL DEFAULT 0,
    -- 1 when active and NULL otherwise: the unique index allows one active connection per company.
    active_slot INTEGER,
    last_test_status TEXT,
    last_test_message TEXT,
    last_tested_at TEXT,
    last_synced_at TEXT,
    created_at TEXT,
    updated_at TEXT,
    UNIQUE (company_id, active_slot)
);
CREATE INDEX IF NOT EXISTS crm_connections_company_provider ON crm_connections(company_id, provider);

CREATE TABLE IF NOT EXISTS data_imports (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    public_id TEXT NOT NULL UNIQUE,
    company_id INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
    crm_connection_id INTEGER REFERENCES crm_connections(id) ON DELETE SET NULL,
    user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    provider TEXT NOT NULL,
    source_type TEXT NOT NULL,
    original_filename TEXT,
    stored_path TEXT,
    status TEXT NOT NULL DEFAULT 'pending',
    total_records INTEGER NOT NULL DEFAULT 0,
    created_count INTEGER NOT NULL DEFAULT 0,
    updated_count INTEGER NOT NULL DEFAULT 0,
    unchanged_count INTEGER NOT NULL DEFAULT 0,
    rejected_count INTEGER NOT NULL DEFAULT 0,
    summary TEXT,
    error_message TEXT,
    started_at TEXT,
    finished_at TEXT,
    created_at TEXT,
    updated_at TEXT
);
CREATE INDEX IF NOT EXISTS data_imports_company_created ON data_imports(company_id, created_at);

CREATE TABLE IF NOT EXISTS data_import_rows (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    data_import_id INTEGER NOT NULL REFERENCES data_imports(id) ON DELETE CASCADE,
    row_number INTEGER NOT NULL,
    external_reference TEXT,
    outcome TEXT NOT NULL,
    property_id INTEGER,
    errors TEXT,
    payload TEXT,
    created_at TEXT,
    updated_at TEXT
);
CREATE INDEX IF NOT EXISTS data_import_rows_import_outcome ON data_import_rows(data_import_id, outcome);

-- An address is the physical place, kept separate from the listing so one place
-- can be marketed many times over its life.
CREATE TABLE IF NOT EXISTS addresses (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    public_id TEXT NOT NULL UNIQUE,
    company_id INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
    flat_number TEXT,
    building_name TEXT,
    building_number TEXT,
    street TEXT,
    address_line_1 TEXT,
    address_line_2 TEXT,
    address_line_3 TEXT,
    locality TEXT,
    town TEXT,
    county TEXT,
    postcode TEXT,
    postcode_normalised TEXT,
    uprn TEXT,
    country TEXT NOT NULL DEFAULT 'GB',
    match_key TEXT,
    created_at TEXT,
    updated_at TEXT,
    UNIQUE (company_id, uprn)
);
CREATE INDEX IF NOT EXISTS addresses_company_postcode ON addresses(company_id, postcode_normalised);
CREATE INDEX IF NOT EXISTS addresses_company_match_key ON addresses(company_id, match_key);

CREATE TABLE IF NOT EXISTS properties (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    public_id TEXT NOT NULL UNIQUE,
    company_id INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
    address_id INTEGER NOT NULL REFERENCES addresses(id) ON DELETE RESTRICT,
    crm_connection_id INTEGER REFERENCES crm_connections(id) ON DELETE SET NULL,
    source_import_id INTEGER REFERENCES data_imports(id) ON DELETE SET NULL,
    source_provider TEXT,
    external_reference TEXT,
    property_type TEXT,
    bedrooms INTEGER,
    bathrooms INTEGER,
    tenure TEXT,
    asking_price INTEGER,
    rental_price INTEGER,
    rent_frequency TEXT,
    status TEXT NOT NULL,
    external_status TEXT,
    summary TEXT,
    listed_at TEXT,
    external_created_at TEXT,
    external_updated_at TEXT,
    source_data TEXT,
    created_at TEXT,
    updated_at TEXT,
    -- External identifiers are unique per company and per CRM provider.
    UNIQUE (company_id, source_provider, external_reference)
);
CREATE INDEX IF NOT EXISTS properties_company_status ON properties(company_id, status);
CREATE INDEX IF NOT EXISTS properties_company_type ON properties(company_id, property_type);
CREATE INDEX IF NOT EXISTS properties_company_created ON properties(company_id, created_at);
CREATE INDEX IF NOT EXISTS properties_address ON properties(address_id);

CREATE TABLE IF NOT EXISTS owners (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    public_id TEXT NOT NULL UNIQUE,
    company_id INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
    crm_connection_id INTEGER REFERENCES crm_connections(id) ON DELETE SET NULL,
    source_import_id INTEGER REFERENCES data_imports(id) ON DELETE SET NULL,
    source_provider TEXT,
    external_reference TEXT,
    owner_type TEXT NOT NULL DEFAULT 'individual',
    title TEXT,
    first_name TEXT,
    last_name TEXT,
    organisation_name TEXT,
    display_name TEXT NOT NULL,
    email TEXT,
    phone TEXT,
    mobile TEXT,
    correspondence_address TEXT,
    correspondence_postcode TEXT,
    notes TEXT,
    created_at TEXT,
    updated_at TEXT,
    UNIQUE (company_id, source_provider, external_reference)
);
CREATE INDEX IF NOT EXISTS owners_company_display_name ON owners(company_id, display_name);

-- Vendor and landlord roles live on the ownership, per property, because an owner
-- can be selling one property while letting another.
CREATE TABLE IF NOT EXISTS ownerships (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    public_id TEXT NOT NULL UNIQUE,
    company_id INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
    property_id INTEGER NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
    owner_id INTEGER NOT NULL REFERENCES owners(id) ON DELETE CASCADE,
    is_vendor INTEGER NOT NULL DEFAULT 0,
    is_landlord INTEGER NOT NULL DEFAULT 0,
    is_primary_contact INTEGER NOT NULL DEFAULT 0,
    ownership_share REAL,
    started_at TEXT,
    ended_at TEXT,
    source_provider TEXT,
    created_at TEXT,
    updated_at TEXT,
    UNIQUE (property_id, owner_id)
);
CREATE INDEX IF NOT EXISTS ownerships_company_owner ON ownerships(company_id, owner_id);
CREATE INDEX IF NOT EXISTS ownerships_company_vendor ON ownerships(company_id, is_vendor);
CREATE INDEX IF NOT EXISTS ownerships_company_landlord ON ownerships(company_id, is_landlord);

CREATE TABLE IF NOT EXISTS property_activities (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    public_id TEXT NOT NULL UNIQUE,
    company_id INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
    property_id INTEGER NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
    crm_connection_id INTEGER REFERENCES crm_connections(id) ON DELETE SET NULL,
    data_import_id INTEGER REFERENCES data_imports(id) ON DELETE SET NULL,
    user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    event_type TEXT NOT NULL,
    event_date TEXT NOT NULL,
    source TEXT NOT NULL,
    description TEXT,
    metadata TEXT,
    created_at TEXT,
    updated_at TEXT
);
CREATE INDEX IF NOT EXISTS activities_property_date ON property_activities(property_id, event_date);
CREATE INDEX IF NOT EXISTS activities_company_date ON property_activities(company_id, event_date);
CREATE INDEX IF NOT EXISTS activities_company_type ON property_activities(company_id, event_type);

-- Background jobs (imports). A single in-process worker claims them in order.
CREATE TABLE IF NOT EXISTS jobs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    type TEXT NOT NULL,
    payload TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending',
    attempts INTEGER NOT NULL DEFAULT 0,
    error TEXT,
    created_at TEXT,
    updated_at TEXT
);
CREATE INDEX IF NOT EXISTS jobs_status ON jobs(status, id);
`;
