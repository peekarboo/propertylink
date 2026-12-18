export interface Option {
    value: string;
    label: string;
}

export interface Options {
    statuses: Option[];
    property_types: Option[];
    tenures: Option[];
    rent_frequencies: Option[];
    providers: Option[];
    owner_types: Option[];
    activity_types: Option[];
    import_statuses: Option[];
    import_source_types: Option[];
}

export interface PaginationLink {
    url: string | null;
    label: string;
    active: boolean;
}

export interface Paginated<T> {
    data: T[];
    current_page: number;
    last_page: number;
    per_page: number;
    from: number | null;
    to: number | null;
    total: number;
    links: PaginationLink[];
    prev_page_url: string | null;
    next_page_url: string | null;
}

export interface Sorting {
    sort: string;
    direction: 'asc' | 'desc';
    per_page: number;
}

export interface Address {
    id: string;
    flat_number: string | null;
    building_name: string | null;
    building_number: string | null;
    street: string | null;
    address_line_1: string | null;
    address_line_2: string | null;
    address_line_3: string | null;
    locality: string | null;
    town: string | null;
    county: string | null;
    postcode: string | null;
    uprn: string | null;
    country: string;
    single_line: string;
    lines: string[];
    properties_count?: number;
    created_at: string;
    updated_at: string;
}

export interface OwnershipSummary {
    id: string;
    roles: ('vendor' | 'landlord')[];
    is_vendor: boolean;
    is_landlord: boolean;
    is_primary_contact: boolean;
    ownership_share: number | null;
    started_at: string | null;
    ended_at: string | null;
    source_provider: string | null;
    owner?: {
        id: string;
        display_name: string;
        owner_type: string;
        email: string | null;
        phone: string | null;
        external_reference: string | null;
    };
    property?: {
        id: string;
        external_reference: string | null;
        status: string;
        status_label: string;
        property_type_label: string | null;
        asking_price: number | null;
        rental_price: number | null;
        rent_frequency: string | null;
        address: string | null;
    };
}

export interface Property {
    id: string;
    external_reference: string | null;
    source_provider: string | null;
    source_provider_label: string;
    property_type: string | null;
    property_type_label: string | null;
    bedrooms: number | null;
    bathrooms: number | null;
    tenure: string | null;
    tenure_label: string | null;
    asking_price: number | null;
    rental_price: number | null;
    rent_frequency: string | null;
    status: string;
    status_label: string;
    external_status: string | null;
    summary: string | null;
    listed_at: string | null;
    external_created_at: string | null;
    external_updated_at: string | null;
    address?: Address;
    owners?: OwnershipSummary[];
    owners_count?: number;
    crm_connection?: { id: string; name: string } | null;
    source_import?: { id: string; source_type: string; original_filename: string | null; created_at: string } | null;
    created_at: string;
    updated_at: string;
}

export interface Owner {
    id: string;
    external_reference: string | null;
    source_provider: string | null;
    source_provider_label: string;
    owner_type: 'individual' | 'organisation';
    title: string | null;
    first_name: string | null;
    last_name: string | null;
    organisation_name: string | null;
    display_name: string;
    email: string | null;
    phone: string | null;
    mobile: string | null;
    correspondence_address: string | null;
    correspondence_postcode: string | null;
    notes: string | null;
    properties_count?: number;
    vendor_count?: number;
    landlord_count?: number;
    created_at: string;
    updated_at: string;
}

export interface Activity {
    id: string;
    event_type: string;
    event_label: string;
    event_date: string;
    source: string;
    source_label: string;
    description: string | null;
    metadata: Record<string, unknown>;
    property?: { id: string; external_reference: string | null; address: string | null };
    user?: { name: string } | null;
    created_at: string;
}

export interface CredentialField {
    key: string;
    label: string;
    secret: boolean;
    help?: string;
}

export interface Provider {
    value: string;
    label: string;
    description: string;
    credential_fields: CredentialField[];
    default_base_url: string;
    example_reference: string;
    statuses: { external: string; internal: string; label: string }[];
}

export interface CrmConnection {
    id: string;
    provider: string;
    provider_label: string;
    name: string;
    base_url: string | null;
    account_reference: string | null;
    credentials: Record<string, string>;
    is_active: boolean;
    last_test_status: 'success' | 'failed' | null;
    last_test_message: string | null;
    last_tested_at: string | null;
    last_synced_at: string | null;
    imports_count?: number;
    created_at: string;
    updated_at: string;
}

export interface Company {
    id: string;
    name: string;
    slug: string;
    contact_name: string | null;
    email: string | null;
    phone: string | null;
    website: string | null;
    address_line_1: string | null;
    address_line_2: string | null;
    town: string | null;
    postcode: string | null;
    is_active: boolean;
    users_count?: number;
    properties_count?: number;
    owners_count?: number;
    active_connection?: CrmConnection | null;
    created_at: string;
    updated_at: string;
}

export interface DataImport {
    id: string;
    provider: string;
    provider_label: string;
    source_type: 'csv' | 'json' | 'api';
    source_type_label: string;
    original_filename: string | null;
    status: 'pending' | 'processing' | 'completed' | 'completed_with_errors' | 'failed';
    status_label: string;
    is_finished: boolean;
    total_records: number;
    created_count: number;
    updated_count: number;
    rejected_count: number;
    unchanged_count: number;
    summary: Record<string, number>;
    error_message: string | null;
    user?: { name: string } | null;
    crm_connection?: { id: string; name: string } | null;
    started_at: string | null;
    finished_at: string | null;
    created_at: string;
}

export interface DataImportRow {
    row_number: number;
    external_reference: string | null;
    outcome: 'created' | 'updated' | 'rejected';
    errors: string[];
    payload: Record<string, unknown> | null;
    property_id?: string | null;
}

export interface SampleFile {
    file: string;
    provider: string;
    format: string;
    records: number;
    description: string;
    size: number;
}
