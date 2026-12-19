import type { PropertyStatus, PropertyType, RentFrequency, Tenure } from '../../domain/enums.js';
import { isLettings } from '../../domain/enums.js';
import { bool, date, int, isoZulu, money, str, ymd } from '../../domain/values.js';
import { BaseAdapter, clamp, keyFor } from '../base.js';
import { CrmApiError, MappingError } from '../errors.js';
import { csvRows, jsonRows } from '../files.js';
import type { ApiPage, ConnectionDetails, CrmFormatter, CrmSimulator, OwnerRecord, PropertyRecord, RawRecord, SimulatorRequest } from '../types.js';
import { addressRecord, ownerRecord } from '../types.js';

/**
 * EstateConnect: nested camelCase JSON, "EC-PRP-000000" references,
 * structured PAF-style address objects and PascalCase statuses.
 */
const STATUSES: Record<string, PropertyStatus> = {
    Appraisal: 'valuation',
    ForSale: 'for_sale',
    UnderOffer: 'under_offer',
    SoldSTC: 'sold_stc',
    Completed: 'sold',
    ToLet: 'to_let',
    LetAgreed: 'let_agreed',
    Tenanted: 'let',
    Withdrawn: 'withdrawn',
};

const TYPES: Record<string, PropertyType> = {
    Detached: 'detached',
    SemiDetached: 'semi_detached',
    Terraced: 'terraced',
    EndTerrace: 'end_of_terrace',
    Bungalow: 'bungalow',
    Cottage: 'cottage',
    Flat: 'flat',
    Maisonette: 'maisonette',
    Studio: 'studio',
    Other: 'other',
};

const TENURES: Record<string, Tenure> = {
    Freehold: 'freehold',
    Leasehold: 'leasehold',
    ShareOfFreehold: 'share_of_freehold',
    Commonhold: 'commonhold',
};

const RENT_FREQUENCIES: Record<string, RentFrequency> = { Monthly: 'pcm', Weekly: 'pw' };

const PAGE_SIZE = 50;
const MAX_CSV_OWNERS = 3;

const obj = (value: unknown): RawRecord => (value && typeof value === 'object' && !Array.isArray(value) ? (value as RawRecord) : {});

export class EstateConnectAdapter extends BaseAdapter {
    provider = 'estateconnect' as const;
    description = 'Nested JSON with structured address objects, "EC-PRP-" references and PascalCase statuses. Authenticates with a bearer API key.';
    credentialFields = [{ key: 'api_key', label: 'API key', secret: true, help: 'Sandbox keys start with "ec_sandbox_".' }];
    propertyReferencePattern = /^EC-PRP-\d{6}$/;
    exampleReference = 'EC-PRP-004521';
    statusMap = STATUSES;

    protected readJson(path: string) {
        return jsonRows(path, ['properties']);
    }

    /** The CSV export is the same data flattened, with up to three owner column groups. */
    protected *readCsv(path: string): Generator<[number, RawRecord]> {
        for (const [line, row] of csvRows(path, ['property_id', 'status', 'postcode'])) {
            const owners = [];
            for (let i = 1; i <= MAX_CSV_OWNERS; i++) {
                if (!row[`owner${i}_contact_id`] && !row[`owner${i}_surname`] && !row[`owner${i}_organisation`]) continue;
                owners.push({
                    contactId: row[`owner${i}_contact_id`] ?? null,
                    roles: String(row[`owner${i}_roles`] ?? '')
                        .split(';')
                        .filter(Boolean),
                    primary: i === 1,
                    name: {
                        title: row[`owner${i}_title`] ?? null,
                        forename: row[`owner${i}_forename`] ?? null,
                        surname: row[`owner${i}_surname`] ?? null,
                    },
                    organisation: row[`owner${i}_organisation`] ?? null,
                    contact: {
                        email: row[`owner${i}_email`] ?? null,
                        phone: row[`owner${i}_phone`] ?? null,
                        mobile: row[`owner${i}_mobile`] ?? null,
                    },
                });
            }
            yield [
                line,
                {
                    propertyId: row.property_id ?? null,
                    marketing: {
                        status: row.status ?? null,
                        askingPrice: row.asking_price != null ? { amount: row.asking_price, currency: 'GBP' } : null,
                        rent: row.rent_amount != null ? { amount: row.rent_amount, frequency: row.rent_frequency ?? null } : null,
                        listedOn: row.listed_on ?? null,
                    },
                    address: {
                        subBuilding: row.sub_building ?? null,
                        buildingName: row.building_name ?? null,
                        buildingNumber: row.building_number ?? null,
                        thoroughfare: row.thoroughfare ?? null,
                        dependentLocality: row.dependent_locality ?? null,
                        postTown: row.post_town ?? null,
                        county: row.county ?? null,
                        postcode: row.postcode ?? null,
                        uprn: row.uprn ?? null,
                    },
                    attributes: {
                        type: row.type ?? null,
                        bedrooms: row.bedrooms ?? null,
                        bathrooms: row.bathrooms ?? null,
                        tenure: row.tenure ?? null,
                    },
                    description: row.description ?? null,
                    owners,
                    audit: { createdAt: row.created_at ?? null, modifiedAt: row.modified_at ?? null },
                },
            ];
        }
    }

    referenceOf(raw: RawRecord): string | null {
        return str(raw.propertyId);
    }

    toPropertyRecord(raw: RawRecord): PropertyRecord {
        if ('_invalid' in raw) throw MappingError.because('The record is not a JSON object.');
        const marketing = obj(raw.marketing);
        const address = obj(raw.address);
        const attributes = obj(raw.attributes);
        const rent = obj(marketing.rent);
        const audit = obj(raw.audit);
        const status = str(marketing.status);
        if (status === null) throw MappingError.because('The marketing status is missing.');
        const subBuilding = str(address.subBuilding);

        return {
            externalReference: this.referenceOf(raw),
            address: addressRecord({
                // "Flat 3" -> "3"; anything else ("Penthouse") is kept as written.
                flat_number: subBuilding === null ? null : subBuilding.replace(/^flat\s+/i, '') || null,
                building_name: str(address.buildingName),
                building_number: str(address.buildingNumber),
                street: str(address.thoroughfare),
                locality: str(address.dependentLocality),
                town: str(address.postTown),
                county: str(address.county),
                postcode: str(address.postcode),
                uprn: str(address.uprn),
            }),
            status: this.mapStatus(status),
            externalStatus: status,
            propertyType: this.mapOptional(TYPES, str(attributes.type), 'property type'),
            bedrooms: int(attributes.bedrooms),
            bathrooms: int(attributes.bathrooms),
            tenure: this.mapOptional(TENURES, str(attributes.tenure), 'tenure'),
            askingPrice: money(obj(marketing.askingPrice).amount),
            rentalPrice: money(rent.amount),
            rentFrequency: this.mapOptional(RENT_FREQUENCIES, str(rent.frequency), 'rent frequency'),
            summary: str(raw.description),
            listedAt: date(marketing.listedOn, 'Y-m-d'),
            createdAt: date(audit.createdAt),
            updatedAt: date(audit.modifiedAt),
            owners: (Array.isArray(raw.owners) ? raw.owners : []).map((owner: unknown) => this.owner(obj(owner))),
            raw,
        };
    }

    private owner(owner: RawRecord): OwnerRecord {
        const roles = (Array.isArray(owner.roles) ? owner.roles : []).map((role: unknown) => String(role).toLowerCase());
        const organisation = str(owner.organisation);
        const name = obj(owner.name);
        const contact = obj(owner.contact);
        return ownerRecord({
            externalReference: str(owner.contactId),
            ownerType: organisation && !str(name.surname) ? 'organisation' : 'individual',
            title: str(name.title),
            firstName: str(name.forename),
            lastName: str(name.surname),
            organisationName: organisation,
            email: str(contact.email),
            phone: str(contact.phone),
            mobile: str(contact.mobile),
            isVendor: roles.includes('vendor'),
            isLandlord: roles.includes('landlord'),
            isPrimaryContact: bool(owner.primary ?? false),
        });
    }

    async fetchPage(connection: ConnectionDetails, cursor: string | null): Promise<ApiPage> {
        this.requireCredentials(connection, 'api_key');
        const page = Math.max(1, Number.parseInt(cursor ?? '1', 10) || 1);
        const body = await this.getJson(
            connection,
            '/v2/properties',
            { page, pageSize: PAGE_SIZE },
            { Authorization: `Bearer ${this.credential(connection, 'api_key')}` },
        );
        if (!Array.isArray(body.properties) || !body.pagination) {
            throw new CrmApiError('EstateConnect returned an unexpected response structure.');
        }
        const pagination = obj(body.pagination);
        const totalPages = Number(pagination.totalPages ?? page);
        return {
            records: body.properties,
            nextCursor: page < totalPages ? String(page + 1) : null,
            total: pagination.totalItems !== undefined ? Number(pagination.totalItems) : null,
        };
    }
}

export class EstateConnectFormatter implements CrmFormatter {
    propertyReference(sequence: number): string {
        return `EC-PRP-${String(sequence).padStart(6, '0')}`;
    }

    ownerReference(sequence: number): string {
        return `EC-CON-${String(sequence).padStart(6, '0')}`;
    }

    toNative(record: PropertyRecord): RawRecord {
        const a = record.address;
        return {
            propertyId: record.externalReference,
            marketing: {
                status: keyFor(STATUSES, record.status),
                department: isLettings(record.status) ? 'Lettings' : 'Sales',
                askingPrice: record.askingPrice !== null ? { amount: record.askingPrice, currency: 'GBP' } : null,
                rent: record.rentalPrice !== null ? { amount: record.rentalPrice, frequency: keyFor(RENT_FREQUENCIES, record.rentFrequency) } : null,
                listedOn: ymd(record.listedAt),
            },
            address: {
                subBuilding: a.flat_number !== null ? (/^\d/.test(a.flat_number) ? `Flat ${a.flat_number}` : a.flat_number) : null,
                buildingName: a.building_name,
                buildingNumber: a.building_number,
                thoroughfare: a.street,
                dependentLocality: a.locality,
                postTown: a.town,
                county: a.county,
                postcode: a.postcode,
                uprn: a.uprn,
            },
            attributes: {
                type: keyFor(TYPES, record.propertyType),
                bedrooms: record.bedrooms,
                bathrooms: record.bathrooms,
                tenure: keyFor(TENURES, record.tenure),
            },
            description: record.summary,
            owners: record.owners.map((o) => ({
                contactId: o.externalReference,
                roles: [o.isVendor ? 'Vendor' : null, o.isLandlord ? 'Landlord' : null].filter(Boolean),
                primary: o.isPrimaryContact,
                name: o.ownerType === 'individual' ? { title: o.title, forename: o.firstName, surname: o.lastName } : null,
                organisation: o.organisationName,
                contact: { email: o.email, phone: o.phone, mobile: o.mobile },
            })),
            audit: { createdAt: isoZulu(record.createdAt), modifiedAt: isoZulu(record.updatedAt) },
        };
    }

    toJsonDocument(records: PropertyRecord[]): RawRecord {
        return { provider: 'EstateConnect', schemaVersion: '2.1', properties: records.map((r) => this.toNative(r)) };
    }

    toCsvRows(records: PropertyRecord[]) {
        return records.map((record) => {
            const n = this.toNative(record);
            const row: Record<string, string | number | null> = {
                property_id: n.propertyId,
                status: n.marketing.status,
                asking_price: n.marketing.askingPrice?.amount ?? null,
                rent_amount: n.marketing.rent?.amount ?? null,
                rent_frequency: n.marketing.rent?.frequency ?? null,
                listed_on: n.marketing.listedOn,
                sub_building: n.address.subBuilding,
                building_name: n.address.buildingName,
                building_number: n.address.buildingNumber,
                thoroughfare: n.address.thoroughfare,
                dependent_locality: n.address.dependentLocality,
                post_town: n.address.postTown,
                county: n.address.county,
                postcode: n.address.postcode,
                uprn: n.address.uprn,
                type: n.attributes.type,
                bedrooms: n.attributes.bedrooms,
                bathrooms: n.attributes.bathrooms,
                tenure: n.attributes.tenure,
                description: n.description,
                created_at: n.audit.createdAt,
                modified_at: n.audit.modifiedAt,
            };
            for (let i = 1; i <= MAX_CSV_OWNERS; i++) {
                const o = n.owners[i - 1];
                row[`owner${i}_contact_id`] = o?.contactId ?? null;
                row[`owner${i}_roles`] = o ? o.roles.join(';') : null;
                row[`owner${i}_title`] = o?.name?.title ?? null;
                row[`owner${i}_forename`] = o?.name?.forename ?? null;
                row[`owner${i}_surname`] = o?.name?.surname ?? null;
                row[`owner${i}_organisation`] = o?.organisation ?? null;
                row[`owner${i}_email`] = o?.contact.email ?? null;
                row[`owner${i}_phone`] = o?.contact.phone ?? null;
                row[`owner${i}_mobile`] = o?.contact.mobile ?? null;
            }
            return row;
        });
    }
}

/** Simulated EstateConnect API: bearer API key, page/pageSize pagination. */
export class EstateConnectSimulator implements CrmSimulator {
    authenticate(request: SimulatorRequest): string | null {
        const token = (request.header('authorization') ?? '').replace(/^Bearer\s+/i, '');
        return /^ec_sandbox_[A-Za-z0-9_]{4,}$/.test(token) ? token : null;
    }

    page(request: SimulatorRequest, records: RawRecord[]): RawRecord {
        const pageSize = clamp(request.query.pageSize, 25, 1, 100);
        const totalPages = Math.max(1, Math.ceil(records.length / pageSize));
        const page = clamp(request.query.page, 1, 1, Number.MAX_SAFE_INTEGER);
        return {
            properties: records.slice((page - 1) * pageSize, page * pageSize),
            pagination: { page, pageSize, totalPages, totalItems: records.length },
        };
    }
}
