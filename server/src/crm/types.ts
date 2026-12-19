import type { CrmProvider, ImportSourceType, OwnerType, PropertyStatus, PropertyType, RentFrequency, Tenure } from '../domain/enums.js';

/** Provider-neutral representation of an address as delivered by a CRM. */
export interface AddressRecord {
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
}

export const ADDRESS_FIELDS: (keyof AddressRecord)[] = [
    'flat_number',
    'building_name',
    'building_number',
    'street',
    'address_line_1',
    'address_line_2',
    'address_line_3',
    'locality',
    'town',
    'county',
    'postcode',
    'uprn',
];

export function addressRecord(values: Partial<AddressRecord>): AddressRecord {
    return Object.fromEntries(ADDRESS_FIELDS.map((key) => [key, values[key] ?? null])) as unknown as AddressRecord;
}

/** An owner as supplied by a CRM, with their role(s) for the property it was attached to. */
export interface OwnerRecord {
    externalReference: string | null;
    ownerType: OwnerType;
    title: string | null;
    firstName: string | null;
    lastName: string | null;
    organisationName: string | null;
    email: string | null;
    phone: string | null;
    mobile: string | null;
    isVendor: boolean;
    isLandlord: boolean;
    isPrimaryContact: boolean;
}

export function ownerRecord(values: Partial<OwnerRecord>): OwnerRecord {
    return {
        externalReference: null,
        ownerType: 'individual',
        title: null,
        firstName: null,
        lastName: null,
        organisationName: null,
        email: null,
        phone: null,
        mobile: null,
        isVendor: false,
        isLandlord: false,
        isPrimaryContact: false,
        ...values,
    };
}

export function ownerDisplayName(owner: Pick<OwnerRecord, 'ownerType' | 'organisationName' | 'title' | 'firstName' | 'lastName'>): string {
    return owner.ownerType === 'organisation'
        ? (owner.organisationName ?? '')
        : [owner.title, owner.firstName, owner.lastName].filter(Boolean).join(' ').trim();
}

/** The platform's internal, provider-neutral shape for one property listing. */
export interface PropertyRecord {
    externalReference: string | null;
    address: AddressRecord;
    status: PropertyStatus | null;
    externalStatus: string | null;
    propertyType: PropertyType | null;
    bedrooms: number | null;
    bathrooms: number | null;
    tenure: Tenure | null;
    askingPrice: number | null;
    rentalPrice: number | null;
    rentFrequency: RentFrequency | null;
    summary: string | null;
    listedAt: Date | null;
    createdAt: Date | null;
    updatedAt: Date | null;
    owners: OwnerRecord[];
    /** The original source record, kept for traceability. */
    raw: Record<string, unknown>;
}

export type RawRecord = Record<string, any>;

/** One page of raw records fetched from a CRM API. */
export interface ApiPage {
    records: RawRecord[];
    nextCursor: string | null;
    total: number | null;
}

export interface ConnectionTestResult {
    successful: boolean;
    message: string;
    availableRecords: number | null;
}

export interface CredentialField {
    key: string;
    label: string;
    secret: boolean;
    help?: string;
}

/** What an adapter needs to know about a connection to call its API. */
export interface ConnectionDetails {
    base_url: string | null;
    credentials: Record<string, string>;
}

/**
 * Everything the core application knows about a CRM provider goes through this contract.
 * Field names, identifier formats, address shapes and status conventions stay inside the adapter.
 */
export interface CrmAdapter {
    provider: CrmProvider;
    description: string;
    credentialFields: CredentialField[];
    /** Every external property reference from this provider must match this. */
    propertyReferencePattern: RegExp;
    exampleReference: string;
    /** The provider's status vocabulary mapped onto the platform's statuses. */
    statusMap: Record<string, PropertyStatus>;
    defaultBaseUrl(): string;
    /** Read a CSV or JSON export into raw records, keyed by 1-based row/record number. */
    readFile(path: string, type: Exclude<ImportSourceType, 'api'>): Iterable<[number, RawRecord]>;
    /** Convert one raw record into the internal structure. Throws MappingError. */
    toPropertyRecord(raw: RawRecord): PropertyRecord;
    /** Best-effort external reference for a raw record, used when reporting rejected rows. */
    referenceOf(raw: RawRecord): string | null;
    /** Throws CrmApiError. */
    fetchPage(connection: ConnectionDetails, cursor: string | null): Promise<ApiPage>;
    testConnection(connection: ConnectionDetails): Promise<ConnectionTestResult>;
}

/** Renders internal records in a provider's native format (sample datasets and the simulators). */
export interface CrmFormatter {
    propertyReference(sequence: number): string;
    ownerReference(sequence: number): string;
    toNative(record: PropertyRecord): RawRecord;
    toJsonDocument(records: PropertyRecord[]): RawRecord;
    toCsvRows(records: PropertyRecord[]): Record<string, string | number | null>[];
}

/** A simulated provider API: how it authenticates callers and how it pages responses. */
export interface SimulatorRequest {
    url: string;
    query: Record<string, string | undefined>;
    header(name: string): string | undefined;
}

export interface CrmSimulator {
    /** A stable account key for valid credentials, or null if they are rejected. */
    authenticate(request: SimulatorRequest): string | null;
    page(request: SimulatorRequest, records: RawRecord[]): RawRecord;
}
