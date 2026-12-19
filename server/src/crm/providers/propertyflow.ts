import type { PropertyStatus, PropertyType, RentFrequency, Tenure } from '../../domain/enums.js';
import { isLettings } from '../../domain/enums.js';
import { normalisePostcode } from '../../domain/postcode.js';
import { bool, date, int, money, str, ymd, ymdHis } from '../../domain/values.js';
import { BaseAdapter, clamp, keyFor } from '../base.js';
import { CrmApiError, MappingError } from '../errors.js';
import { csvRows, jsonRows } from '../files.js';
import type { ApiPage, ConnectionDetails, CrmFormatter, CrmSimulator, OwnerRecord, PropertyRecord, RawRecord, SimulatorRequest } from '../types.js';
import { addressRecord, ownerRecord } from '../types.js';

/**
 * PropertyFlow: flat snake_case records, integer identifiers, unspaced postcodes,
 * SCREAMING_SNAKE statuses whose meaning depends on the transaction type, and
 * separate "vendors" / "landlords" contact lists.
 */
const STATUSES: Record<string, PropertyStatus> = {
    VALUATION: 'valuation',
    'SALE/AVAILABLE': 'for_sale',
    UNDER_OFFER: 'under_offer',
    SSTC: 'sold_stc',
    COMPLETED: 'sold',
    'LETTING/AVAILABLE': 'to_let',
    LET_AGREED: 'let_agreed',
    TENANTED: 'let',
    WITHDRAWN: 'withdrawn',
};

const TYPES: Record<string, PropertyType> = {
    HOUSE_DETACHED: 'detached',
    HOUSE_SEMI: 'semi_detached',
    HOUSE_TERRACED: 'terraced',
    HOUSE_END_TERRACE: 'end_of_terrace',
    BUNGALOW: 'bungalow',
    COTTAGE: 'cottage',
    FLAT: 'flat',
    MAISONETTE: 'maisonette',
    STUDIO: 'studio',
    OTHER: 'other',
};

const TENURES: Record<string, Tenure> = {
    FREEHOLD: 'freehold',
    LEASEHOLD: 'leasehold',
    SHARE_OF_FREEHOLD: 'share_of_freehold',
    COMMONHOLD: 'commonhold',
};

const RENT_FREQUENCIES: Record<string, RentFrequency> = { PCM: 'pcm', PW: 'pw' };

const LISTING_FIELDS = [
    'listing_id', 'transaction_type', 'status', 'price', 'price_frequency', 'prop_type', 'beds', 'baths',
    'tenure_type', 'addr_flat', 'addr_house_name', 'addr_house_no', 'addr_street', 'addr_locality',
    'addr_town', 'addr_county', 'addr_postcode', 'uprn', 'summary', 'date_listed', 'date_created', 'date_updated',
]; // prettier-ignore

const CONTACT_FIELDS = ['contact_id', 'salutation', 'forename', 'surname', 'company_name', 'email_address', 'tel_home', 'tel_mobile', 'is_primary'];

const PAGE_SIZE = 50;

const pick = (row: RawRecord, keys: string[]): RawRecord => Object.fromEntries(keys.filter((k) => k in row).map((k) => [k, row[k]]));
const upper = (value: unknown) => (str(value) ?? '').toUpperCase();

export class PropertyFlowAdapter extends BaseAdapter {
    provider = 'propertyflow' as const;
    description =
        'Flat snake_case records with integer listing IDs, unspaced postcodes and transaction-dependent statuses. Authenticates with an API key and agency ID header pair.';
    credentialFields = [
        { key: 'agency_id', label: 'Agency ID', secret: false, help: 'Numeric agency identifier.' },
        { key: 'api_key', label: 'API key', secret: true, help: 'Sandbox keys start with "pf_test_".' },
    ];
    propertyReferencePattern = /^\d{5,9}$/;
    exampleReference = '1004521';
    statusMap = STATUSES;

    protected readJson(path: string) {
        return jsonRows(path, ['data', 'listings']);
    }

    /** The CSV export has one row per listing/contact pair; rows are grouped back into listings. */
    protected *readCsv(path: string): Generator<[number, RawRecord]> {
        const listings = new Map<string, { line: number; listing: RawRecord }>();
        for (const [line, row] of csvRows(path, ['listing_id', 'transaction_type', 'status', 'addr_postcode'])) {
            const key = row.listing_id ?? `__line_${line}`;
            if (!listings.has(key)) listings.set(key, { line, listing: { ...pick(row, LISTING_FIELDS), vendors: [], landlords: [] } });
            const role = upper(row.contact_role);
            if (row.contact_id != null && (role === 'VENDOR' || role === 'LANDLORD')) {
                listings.get(key)!.listing[role === 'VENDOR' ? 'vendors' : 'landlords'].push(pick(row, CONTACT_FIELDS));
            }
        }
        for (const { line, listing } of listings.values()) yield [line, listing];
    }

    referenceOf(raw: RawRecord): string | null {
        return str(raw.listing_id);
    }

    toPropertyRecord(raw: RawRecord): PropertyRecord {
        if ('_invalid' in raw) throw MappingError.because('The record is not a JSON object.');
        const transaction = upper(raw.transaction_type);
        const status = upper(raw.status);
        if (transaction !== 'SALE' && transaction !== 'LETTING') throw MappingError.because('transaction_type must be SALE or LETTING.');
        if (status === '') throw MappingError.because('The status is missing.');
        const isLetting = transaction === 'LETTING';
        const price = money(raw.price);

        return {
            externalReference: this.referenceOf(raw),
            address: addressRecord({
                flat_number: str(raw.addr_flat),
                building_name: str(raw.addr_house_name),
                building_number: str(raw.addr_house_no),
                street: str(raw.addr_street),
                locality: str(raw.addr_locality),
                town: str(raw.addr_town),
                county: str(raw.addr_county),
                postcode: str(raw.addr_postcode),
                uprn: str(raw.uprn),
            }),
            status: this.mapStatus(status === 'AVAILABLE' ? `${transaction}/AVAILABLE` : status),
            externalStatus: `${transaction}:${status}`,
            propertyType: this.mapOptional(TYPES, str(raw.prop_type), 'prop_type'),
            bedrooms: int(raw.beds),
            bathrooms: int(raw.baths),
            tenure: this.mapOptional(TENURES, str(raw.tenure_type), 'tenure_type'),
            askingPrice: isLetting ? null : price,
            rentalPrice: isLetting ? price : null,
            rentFrequency: isLetting ? (this.mapOptional(RENT_FREQUENCIES, upper(raw.price_frequency) || null, 'price_frequency') ?? 'pcm') : null,
            summary: str(raw.summary),
            listedAt: date(raw.date_listed, 'Y-m-d'),
            createdAt: date(raw.date_created),
            updatedAt: date(raw.date_updated),
            owners: this.owners(Array.isArray(raw.vendors) ? raw.vendors : [], Array.isArray(raw.landlords) ? raw.landlords : []),
            raw,
        };
    }

    /** A contact listed as both vendor and landlord is merged into one owner with both roles. */
    private owners(vendors: RawRecord[], landlords: RawRecord[]): OwnerRecord[] {
        const owners = new Map<string, OwnerRecord>();
        let anonymous = 0;
        for (const [role, contacts] of [
            ['vendor', vendors],
            ['landlord', landlords],
        ] as const) {
            for (const contact of contacts) {
                const id = str(contact?.contact_id);
                const key = id ?? `_anonymous_${anonymous++}`;
                if (!owners.has(key)) {
                    owners.set(
                        key,
                        ownerRecord({
                            externalReference: id,
                            ownerType: str(contact.company_name) && !str(contact.surname) ? 'organisation' : 'individual',
                            title: str(contact.salutation),
                            firstName: str(contact.forename),
                            lastName: str(contact.surname),
                            organisationName: str(contact.company_name),
                            email: str(contact.email_address),
                            phone: str(contact.tel_home),
                            mobile: str(contact.tel_mobile),
                            isPrimaryContact: bool(contact.is_primary ?? false),
                        }),
                    );
                }
                if (role === 'vendor') owners.get(key)!.isVendor = true;
                else owners.get(key)!.isLandlord = true;
            }
        }
        return [...owners.values()];
    }

    async fetchPage(connection: ConnectionDetails, cursor: string | null): Promise<ApiPage> {
        this.requireCredentials(connection, 'agency_id', 'api_key');
        const body = await this.getJson(
            connection,
            '/api/listings',
            { limit: PAGE_SIZE, cursor },
            { 'X-PF-Api-Key': this.credential(connection, 'api_key')!, 'X-PF-Agency': this.credential(connection, 'agency_id')! },
        );
        if (!Array.isArray(body.data)) throw new CrmApiError('PropertyFlow returned an unexpected response structure.');
        return {
            records: body.data,
            nextCursor: str(body.meta?.next_cursor),
            total: body.meta?.total !== undefined ? Number(body.meta.total) : null,
        };
    }
}

export class PropertyFlowFormatter implements CrmFormatter {
    propertyReference(sequence: number): string {
        return String(1000000 + sequence);
    }

    ownerReference(sequence: number): string {
        return String(70000 + sequence);
    }

    toNative(record: PropertyRecord): RawRecord {
        const a = record.address;
        const isLetting = isLettings(record.status) || (record.rentalPrice !== null && record.askingPrice === null);
        const statusKey = keyFor(STATUSES, record.status);
        const status = statusKey?.includes('/') ? statusKey.split('/')[1] : statusKey;
        const numeric = (value: string | null) => (value !== null && /^\d+$/.test(value) ? Number(value) : value);
        const contact = (o: OwnerRecord) => ({
            contact_id: numeric(o.externalReference),
            salutation: o.title,
            forename: o.firstName,
            surname: o.lastName,
            company_name: o.organisationName,
            email_address: o.email,
            tel_home: o.phone,
            tel_mobile: o.mobile,
            is_primary: o.isPrimaryContact,
        });
        return {
            listing_id: numeric(record.externalReference),
            transaction_type: isLetting ? 'LETTING' : 'SALE',
            status,
            price: isLetting ? record.rentalPrice : record.askingPrice,
            price_frequency: isLetting ? (keyFor(RENT_FREQUENCIES, record.rentFrequency) ?? 'PCM') : null,
            prop_type: keyFor(TYPES, record.propertyType),
            beds: record.bedrooms,
            baths: record.bathrooms,
            tenure_type: keyFor(TENURES, record.tenure),
            addr_flat: a.flat_number,
            addr_house_name: a.building_name,
            addr_house_no: a.building_number,
            addr_street: a.street,
            addr_locality: a.locality,
            addr_town: a.town,
            addr_county: a.county,
            addr_postcode: normalisePostcode(a.postcode),
            uprn: numeric(a.uprn),
            summary: record.summary,
            date_listed: ymd(record.listedAt),
            date_created: ymdHis(record.createdAt),
            date_updated: ymdHis(record.updatedAt),
            vendors: record.owners.filter((o) => o.isVendor).map(contact),
            landlords: record.owners.filter((o) => o.isLandlord).map(contact),
        };
    }

    toJsonDocument(records: PropertyRecord[]): RawRecord {
        return { data: records.map((r) => this.toNative(r)), meta: { count: records.length, format: 'propertyflow.listings.v3' } };
    }

    toCsvRows(records: PropertyRecord[]) {
        const rows: Record<string, string | number | null>[] = [];
        for (const record of records) {
            const native = this.toNative(record);
            const listing = pick(native, LISTING_FIELDS);
            const contacts: RawRecord[] = [
                ...native.vendors.map((c: RawRecord) => ({ contact_role: 'VENDOR', ...c })),
                ...native.landlords.map((c: RawRecord) => ({ contact_role: 'LANDLORD', ...c })),
            ];
            if (!contacts.length) contacts.push({ contact_role: null, ...Object.fromEntries(CONTACT_FIELDS.map((f) => [f, null])) });
            for (const contact of contacts) {
                rows.push({ ...listing, ...contact, is_primary: contact.is_primary === null ? null : contact.is_primary ? 'Y' : 'N' });
            }
        }
        return rows;
    }
}

/** Simulated PropertyFlow API: X-PF-Api-Key + X-PF-Agency headers, opaque cursor pagination. */
export class PropertyFlowSimulator implements CrmSimulator {
    authenticate(request: SimulatorRequest): string | null {
        const key = request.header('x-pf-api-key') ?? '';
        const agency = request.header('x-pf-agency') ?? '';
        return /^pf_test_[A-Za-z0-9]{6,}$/.test(key) && /^\d{3,8}$/.test(agency) ? `${agency}:${key}` : null;
    }

    page(request: SimulatorRequest, records: RawRecord[]): RawRecord {
        const limit = clamp(request.query.limit, 25, 1, 100);
        let offset = 0;
        if (request.query.cursor) {
            const decoded = Buffer.from(request.query.cursor, 'base64').toString('utf8');
            offset = decoded.startsWith('offset:') ? Math.max(0, Number.parseInt(decoded.slice(7), 10) || 0) : 0;
        }
        const next = offset + limit < records.length ? Buffer.from(`offset:${offset + limit}`).toString('base64') : null;
        return { data: records.slice(offset, offset + limit), meta: { total: records.length, limit, next_cursor: next } };
    }
}
