import type { PropertyStatus, PropertyType, RentFrequency, Tenure } from '../../domain/enums.js';
import { isLettings, PROPERTY_STATUSES } from '../../domain/enums.js';
import { uuid5 } from '../../domain/ids.js';
import { date, dmy, int, money, splitName, str } from '../../domain/values.js';
import { BaseAdapter, clamp, keyFor } from '../base.js';
import { CrmApiError, MappingError } from '../errors.js';
import { csvRows, jsonRows } from '../files.js';
import type {
    AddressRecord,
    ApiPage,
    ConnectionDetails,
    CrmFormatter,
    CrmSimulator,
    OwnerRecord,
    PropertyRecord,
    RawRecord,
    SimulatorRequest,
} from '../types.js';
import { addressRecord, ownerDisplayName, ownerRecord } from '../types.js';

/**
 * RealtyBase: a legacy, OData-style API. PascalCase fields, braced GUID references,
 * free-text address lines, numeric status codes qualified by department,
 * UK-format dates and single "FullName" contact names.
 */
const STATUSES: Record<string, PropertyStatus> = {
    '0': 'valuation',
    'S:1': 'for_sale',
    '2': 'under_offer',
    '3': 'sold_stc',
    '4': 'sold',
    'L:1': 'to_let',
    '5': 'let_agreed',
    '6': 'let',
    '7': 'withdrawn',
};

const TYPES: Record<string, PropertyType> = {
    'House - Detached': 'detached',
    'House - Semi-Detached': 'semi_detached',
    'House - Terraced': 'terraced',
    'House - End Terrace': 'end_of_terrace',
    Bungalow: 'bungalow',
    Cottage: 'cottage',
    Flat: 'flat',
    Maisonette: 'maisonette',
    Studio: 'studio',
    Other: 'other',
};

const TENURES: Record<string, Tenure> = { F: 'freehold', L: 'leasehold', S: 'share_of_freehold', C: 'commonhold' };
const RENT_FREQUENCIES: Record<string, RentFrequency> = { M: 'pcm', W: 'pw' };
const CSV_SEPARATOR = '|';
const PAGE_SIZE = 50;

const upper = (value: unknown) => (str(value) ?? '').toUpperCase();

export function normaliseGuid(value: unknown): string | null {
    const text = str(value);
    return text === null ? null : text.replace(/^[{} ]+|[{} ]+$/g, '').toUpperCase();
}

export class RealtyBaseAdapter extends BaseAdapter {
    provider = 'realtybase' as const;
    description =
        'Legacy OData-style API with braced GUID references, free-text address lines, numeric status codes and UK date formats. Authenticates with HTTP Basic credentials.';
    credentialFields = [
        { key: 'username', label: 'Username', secret: false },
        { key: 'password', label: 'Password', secret: true, help: 'Sandbox passwords start with "rb-sandbox-".' },
    ];
    propertyReferencePattern = /^[0-9A-F]{8}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{12}$/;
    exampleReference = '{9B2F4C1E-5A7D-4E21-8C3B-0D6E1F2A3B4C}';
    statusMap = STATUSES;

    protected readJson(path: string) {
        return jsonRows(path, ['value']);
    }

    /** The CSV holds the premise as one comma-separated "Address" column and clients as pipe-separated, position-aligned columns. */
    protected *readCsv(path: string): Generator<[number, RawRecord]> {
        for (const [line, row] of csvRows(path, ['PropertyGuid', 'Department', 'StatusCode', 'Postcode'])) {
            const split = (column: string) => (row[column] == null ? [] : row[column]!.split(CSV_SEPARATOR));
            const clients = split('ClientGuids').map((guid, i) => ({
                ClientGuid: guid,
                FullName: split('ClientNames')[i] ?? null,
                CompanyName: split('ClientCompanies')[i] ?? null,
                Email: split('ClientEmails')[i] ?? null,
                Telephone: split('ClientPhones')[i] ?? null,
                Relationship: split('ClientRelationships')[i] ?? null,
                PrimaryContact: i === 0 ? 'Y' : 'N',
            }));
            yield [
                line,
                {
                    PropertyGuid: row.PropertyGuid ?? null,
                    Department: row.Department ?? null,
                    StatusCode: row.StatusCode ?? null,
                    AddressLines: String(row.Address ?? '')
                        .split(',')
                        .map((part) => part.trim())
                        .filter(Boolean),
                    District: row.District ?? null,
                    Town: row.Town ?? null,
                    County: row.County ?? null,
                    Postcode: row.Postcode ?? null,
                    UPRN: row.UPRN ?? null,
                    PropertyCategory: row.PropertyCategory ?? null,
                    Beds: row.Beds ?? null,
                    Baths: row.Baths ?? null,
                    Tenure: row.Tenure ?? null,
                    AskingPrice: row.AskingPrice ?? null,
                    Rent: row.Rent ?? null,
                    RentPeriod: row.RentPeriod ?? null,
                    Narrative: row.Narrative ?? null,
                    DateOnMarket: row.DateOnMarket ?? null,
                    Created: row.Created ?? null,
                    LastModified: row.LastModified ?? null,
                    Clients: clients,
                },
            ];
        }
    }

    referenceOf(raw: RawRecord): string | null {
        return normaliseGuid(raw.PropertyGuid);
    }

    toPropertyRecord(raw: RawRecord): PropertyRecord {
        if ('_invalid' in raw) throw MappingError.because('The record is not a JSON object.');
        const department = upper(raw.Department);
        const code = str(raw.StatusCode);
        if (department !== 'S' && department !== 'L') throw MappingError.because('Department must be "S" (sales) or "L" (lettings).');
        if (code === null) throw MappingError.because('The status code is missing.');
        const isLetting = department === 'L';

        return {
            externalReference: this.referenceOf(raw),
            address: this.parseAddress(raw),
            status: this.mapStatus(code === '1' ? `${department}:1` : code),
            externalStatus: `${department}:${code}`,
            propertyType: this.mapOptional(TYPES, str(raw.PropertyCategory), 'PropertyCategory'),
            bedrooms: int(raw.Beds),
            bathrooms: int(raw.Baths),
            tenure: this.mapOptional(TENURES, upper(raw.Tenure) || null, 'Tenure'),
            askingPrice: isLetting ? null : money(raw.AskingPrice),
            rentalPrice: isLetting ? money(raw.Rent) : null,
            rentFrequency: isLetting ? (this.mapOptional(RENT_FREQUENCIES, upper(raw.RentPeriod) || null, 'RentPeriod') ?? 'pcm') : null,
            summary: str(raw.Narrative),
            listedAt: date(raw.DateOnMarket, 'd/m/Y'),
            createdAt: date(raw.Created, 'd/m/Y H:i'),
            updatedAt: date(raw.LastModified, 'd/m/Y H:i'),
            owners: (Array.isArray(raw.Clients) ? raw.Clients : []).map((client: RawRecord) => this.owner(client ?? {})),
            raw,
        };
    }

    /** Break free-text premise lines ("Flat 4", "Rose Court", "22 Elm Road") into flat, building name, number and street. */
    parseAddress(raw: RawRecord): AddressRecord {
        const tokens: string[] = [];
        for (const line of Array.isArray(raw.AddressLines) ? raw.AddressLines : []) {
            for (const token of String(line).split(',')) if (token.trim() !== '') tokens.push(token.trim());
        }
        let flat: string | null = null;
        let buildingNumber: string | null = null;
        let street: string | null = null;
        const remaining: string[] = [];
        for (const token of tokens) {
            let match: RegExpMatchArray | null;
            if (flat === null && (match = token.match(/^(?:flat|apartment|apt\.?)\s+(\S+)$/i))) {
                flat = match[1];
            } else if (street === null && (match = token.match(/^(\d+[A-Za-z]?(?:-\d+[A-Za-z]?)?)\s+(.+)$/))) {
                [buildingNumber, street] = [match[1], match[2]];
            } else {
                remaining.push(token);
            }
        }
        if (street === null && remaining.length) street = remaining.pop()!;
        return addressRecord({
            flat_number: flat,
            building_name: remaining.length ? remaining.join(', ') : null,
            building_number: buildingNumber,
            street,
            locality: str(raw.District),
            town: str(raw.Town),
            county: str(raw.County),
            postcode: str(raw.Postcode),
            uprn: str(raw.UPRN),
        });
    }

    private owner(client: RawRecord): OwnerRecord {
        const relationship = (str(client.Relationship) ?? '').toLowerCase();
        const company = str(client.CompanyName);
        const fullName = str(client.FullName);
        const name = splitName(fullName);
        return ownerRecord({
            externalReference: normaliseGuid(client.ClientGuid),
            ownerType: company && !fullName ? 'organisation' : 'individual',
            title: name.title,
            firstName: name.first_name,
            lastName: name.last_name,
            organisationName: company,
            email: str(client.Email),
            phone: str(client.Telephone),
            mobile: str(client.Mobile),
            isVendor: relationship.includes('vendor'),
            isLandlord: relationship.includes('landlord'),
            isPrimaryContact: upper(client.PrimaryContact) === 'Y',
        });
    }

    async fetchPage(connection: ConnectionDetails, cursor: string | null): Promise<ApiPage> {
        this.requireCredentials(connection, 'username', 'password');
        const skip = Math.max(0, Number.parseInt(cursor ?? '0', 10) || 0);
        const auth = Buffer.from(`${this.credential(connection, 'username')}:${this.credential(connection, 'password')}`).toString('base64');
        const body = await this.getJson(
            connection,
            '/odata/Properties',
            { $top: PAGE_SIZE, $skip: skip, $count: 'true' },
            { Authorization: `Basic ${auth}` },
        );
        if (!Array.isArray(body.value)) throw new CrmApiError('RealtyBase returned an unexpected response structure.');
        let next: string | null = null;
        const nextLink = str(body['@odata.nextLink']);
        if (nextLink) {
            const nextSkip = new URL(nextLink, 'http://localhost').searchParams.get('$skip');
            next = nextSkip !== null ? String(Number.parseInt(nextSkip, 10) || 0) : null;
        }
        return { records: body.value, nextCursor: next, total: body['@odata.count'] !== undefined ? Number(body['@odata.count']) : null };
    }
}

export class RealtyBaseFormatter implements CrmFormatter {
    propertyReference(sequence: number): string {
        return uuid5(`https://realtybase.example/property/${sequence}`).toUpperCase();
    }

    ownerReference(sequence: number): string {
        return uuid5(`https://realtybase.example/client/${sequence}`).toUpperCase();
    }

    toNative(record: PropertyRecord): RawRecord {
        const a = record.address;
        const isLetting = isLettings(record.status) || (record.rentalPrice !== null && record.askingPrice === null);
        const statusKey = keyFor(STATUSES, record.status) ?? '';
        const statusCode = statusKey.includes(':') ? Number(statusKey.split(':')[1]) : statusKey === '' ? null : Number(statusKey);
        const lines: string[] = [];
        if (a.flat_number !== null || a.building_name !== null) {
            lines.push([a.flat_number !== null ? `Flat ${a.flat_number}` : null, a.building_name].filter(Boolean).join(', '));
        }
        const premise = [a.building_number, a.street].filter(Boolean).join(' ').trim();
        if (premise) lines.push(premise);
        return {
            PropertyGuid: record.externalReference ? `{${record.externalReference}}` : null,
            Department: isLetting ? 'L' : 'S',
            StatusCode: statusCode,
            StatusText: record.status ? PROPERTY_STATUSES[record.status] : null,
            AddressLines: lines,
            District: a.locality,
            Town: a.town,
            County: a.county,
            Postcode: a.postcode,
            UPRN: a.uprn,
            PropertyCategory: keyFor(TYPES, record.propertyType),
            Beds: record.bedrooms !== null ? String(record.bedrooms) : null,
            Baths: record.bathrooms !== null ? String(record.bathrooms) : null,
            Tenure: keyFor(TENURES, record.tenure),
            AskingPrice: isLetting || record.askingPrice === null ? null : record.askingPrice.toFixed(2),
            Rent: isLetting && record.rentalPrice !== null ? record.rentalPrice.toFixed(2) : null,
            RentPeriod: isLetting ? (keyFor(RENT_FREQUENCIES, record.rentFrequency) ?? 'M') : null,
            Narrative: record.summary,
            DateOnMarket: dmy(record.listedAt),
            Created: dmy(record.createdAt, true),
            LastModified: dmy(record.updatedAt, true),
            Clients: record.owners.map((o) => ({
                ClientGuid: o.externalReference ? `{${o.externalReference}}` : null,
                FullName: o.ownerType === 'individual' ? ownerDisplayName(o) : null,
                CompanyName: o.organisationName,
                Email: o.email,
                Telephone: o.phone,
                Mobile: o.mobile,
                Relationship: [o.isVendor ? 'Vendor' : null, o.isLandlord ? 'Landlord' : null].filter(Boolean).join('/'),
                PrimaryContact: o.isPrimaryContact ? 'Y' : 'N',
            })),
        };
    }

    toJsonDocument(records: PropertyRecord[]): RawRecord {
        return { '@odata.context': 'https://realtybase.example/odata/$metadata#Properties', value: records.map((r) => this.toNative(r)) };
    }

    toCsvRows(records: PropertyRecord[]) {
        const join = (clients: RawRecord[], key: string) => (clients.length ? clients.map((c) => String(c[key] ?? '')).join(CSV_SEPARATOR) : null);
        return records.map((record) => {
            const n = this.toNative(record);
            return {
                PropertyGuid: n.PropertyGuid,
                Department: n.Department,
                StatusCode: n.StatusCode,
                Address: n.AddressLines.join(', '),
                District: n.District,
                Town: n.Town,
                County: n.County,
                Postcode: n.Postcode,
                UPRN: n.UPRN,
                PropertyCategory: n.PropertyCategory,
                Beds: n.Beds,
                Baths: n.Baths,
                Tenure: n.Tenure,
                AskingPrice: n.AskingPrice,
                Rent: n.Rent,
                RentPeriod: n.RentPeriod,
                Narrative: n.Narrative,
                DateOnMarket: n.DateOnMarket,
                Created: n.Created,
                LastModified: n.LastModified,
                ClientGuids: join(n.Clients, 'ClientGuid'),
                ClientNames: join(n.Clients, 'FullName'),
                ClientCompanies: join(n.Clients, 'CompanyName'),
                ClientEmails: join(n.Clients, 'Email'),
                ClientPhones: join(n.Clients, 'Telephone'),
                ClientRelationships: join(n.Clients, 'Relationship'),
            };
        });
    }
}

/** Simulated RealtyBase OData API: HTTP Basic auth, $top / $skip paging with @odata.nextLink. */
export class RealtyBaseSimulator implements CrmSimulator {
    authenticate(request: SimulatorRequest): string | null {
        const header = request.header('authorization') ?? '';
        if (!/^Basic\s+/i.test(header)) return null;
        const decoded = Buffer.from(header.replace(/^Basic\s+/i, ''), 'base64').toString('utf8');
        const separator = decoded.indexOf(':');
        if (separator < 0) return null;
        const user = decoded.slice(0, separator);
        const password = decoded.slice(separator + 1);
        return /^[A-Za-z0-9._-]{3,}$/.test(user) && password.startsWith('rb-sandbox-') && password.length >= 15 ? user.toLowerCase() : null;
    }

    page(request: SimulatorRequest, records: RawRecord[]): RawRecord {
        const top = clamp(request.query.$top, 25, 1, 100);
        const skip = clamp(request.query.$skip, 0, 0, Number.MAX_SAFE_INTEGER);
        const body: RawRecord = { '@odata.context': `${request.url}/$metadata#Properties` };
        if (['1', 'true', 'yes', 'on'].includes(String(request.query.$count ?? '').toLowerCase())) body['@odata.count'] = records.length;
        body.value = records.slice(skip, skip + top);
        if (skip + top < records.length) {
            body['@odata.nextLink'] = `${request.url}?${new URLSearchParams({ $top: String(top), $skip: String(skip + top), $count: 'true' })}`;
        }
        return body;
    }
}
