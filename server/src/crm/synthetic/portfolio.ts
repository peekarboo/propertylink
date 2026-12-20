import type { PropertyStatus, PropertyType, Tenure } from '../../domain/enums.js';
import { isFlat, isLettings, isSales, PROPERTY_TYPES } from '../../domain/enums.js';
import { addDays, startOfDay } from '../../domain/values.js';
import type { AddressRecord, CrmFormatter, OwnerRecord, PropertyRecord } from '../types.js';
import { addressRecord, ownerRecord } from '../types.js';
import { FIRST_NAMES_FEMALE, FIRST_NAMES_MALE, LAST_NAMES } from './names.js';
import { Random } from './random.js';

/** [town, county, postcode area, typical house price] */
const TOWNS: [string, string, string, number][] = [
    ['Leeds', 'West Yorkshire', 'LS', 260000], ['Bristol', 'Bristol', 'BS', 360000],
    ['Bath', 'Somerset', 'BA', 450000], ['Manchester', 'Greater Manchester', 'M', 250000],
    ['York', 'North Yorkshire', 'YO', 330000], ['Norwich', 'Norfolk', 'NR', 280000],
    ['Exeter', 'Devon', 'EX', 320000], ['Nottingham', 'Nottinghamshire', 'NG', 230000],
    ['Reading', 'Berkshire', 'RG', 400000], ['Brighton', 'East Sussex', 'BN', 440000],
    ['Cambridge', 'Cambridgeshire', 'CB', 500000], ['Oxford', 'Oxfordshire', 'OX', 520000],
    ['Sheffield', 'South Yorkshire', 'S', 220000], ['Leicester', 'Leicestershire', 'LE', 240000],
    ['Chester', 'Cheshire', 'CH', 290000], ['Durham', 'County Durham', 'DH', 180000],
    ['Lincoln', 'Lincolnshire', 'LN', 210000], ['Guildford', 'Surrey', 'GU', 560000],
    ['Canterbury', 'Kent', 'CT', 380000], ['Harrogate', 'North Yorkshire', 'HG', 340000],
]; // prettier-ignore

const STREET_NAMES = [
    'Mill', 'Church', 'Station', 'Victoria', 'Oak', 'Elm', 'Park', 'Queens', 'Kings', 'Manor', 'Orchard',
    'Meadow', 'Willow', 'Chestnut', 'Albert', 'Highfield', 'Grange', 'Springfield', 'Beech', 'Riverside',
    'Westfield', 'Cedar', 'Hawthorn', 'Rectory', 'Windsor', 'Brook', 'Hillside', 'Ashgrove', 'Lime', 'Belmont',
]; // prettier-ignore
const STREET_SUFFIXES = ['Road', 'Lane', 'Street', 'Avenue', 'Close', 'Crescent', 'Gardens', 'Way', 'Drive', 'Terrace', 'Grove', 'Place'];
const BLOCK_SUFFIXES = ['Court', 'House', 'Lodge', 'Mansions', 'Point', 'Apartments', 'Wharf', 'Heights'];
const HOUSE_NAMES = [
    'Rose Cottage',
    'The Old Rectory',
    'Ivy House',
    'The Willows',
    'Orchard End',
    'Holly Lodge',
    'The Granary',
    'Fern Cottage',
    'Meadow View',
    'Brook House',
];
const LOCALITIES = ['Westbury', 'Northgate', 'Easton', 'Southfields', 'Highbury Park', 'Kingsmead', 'Abbeyfield', 'Moorside'];
const ORGANISATIONS = ['Holdings Ltd', 'Property Investments Ltd', 'Estates LLP', 'Lettings Ltd', 'Residential Ltd', 'Homes Ltd'];
const EMAIL_DOMAINS = ['example.com', 'example.org', 'example.net'];
const FEATURES = [
    'close to local amenities', 'with a private rear garden', 'offered with no onward chain',
    'within walking distance of the station', 'recently refurbished throughout', 'with off-street parking',
]; // prettier-ignore

const EARLIEST = new Date('2021-01-01T00:00:00Z');
const LATEST_CREATED = new Date('2026-11-15T00:00:00Z');
const LATEST_UPDATED = new Date('2026-12-01T00:00:00Z');
const LATEST_RELIST = new Date('2026-10-01T00:00:00Z');

/** Deep copy of a record (dates included). */
export function cloneRecord(record: PropertyRecord): PropertyRecord {
    return {
        ...record,
        address: { ...record.address },
        owners: record.owners.map((o) => ({ ...o })),
        listedAt: record.listedAt && new Date(record.listedAt),
        createdAt: record.createdAt && new Date(record.createdAt),
        updatedAt: record.updatedAt && new Date(record.updatedAt),
        raw: { ...record.raw },
    };
}

function withSecondsZeroed(date: Date): Date {
    return new Date(Math.floor(date.getTime() / 60000) * 60000);
}

function addMonths(date: Date, months: number): Date {
    const result = new Date(date);
    result.setUTCMonth(result.getUTCMonth() + months);
    return result;
}

/** Numbers in the ranges Ofcom reserves for drama, which are never allocated to anyone. */
export const fictionalPhone = (n: number) => `01632 960${String(n % 1000).padStart(3, '0')}`;
export const fictionalMobile = (n: number) => `07700 900${String(n % 1000).padStart(3, '0')}`;

/**
 * Deterministically generates entirely synthetic property portfolios.
 *
 * Nothing here is real: names are random combinations, phone numbers use the ranges
 * Ofcom reserves for drama (01632 960xxx, 07700 900xxx), email addresses use the
 * reserved example.* domains and UPRNs use a 9xxxxxxxxxxx range.
 * The same seed always produces the same portfolio.
 */
export class PortfolioGenerator {
    private random: Random;
    private ownerSequence = 1;
    private uprnSequence = 0;
    private ownerPool: { owner: OwnerRecord; market: string }[] = [];

    constructor(private seed = 1) {
        this.random = new Random(seed);
    }

    /** Generate a portfolio of listings rendered with a provider's identifiers. */
    generate(count: number, formatter: CrmFormatter, firstPropertySequence = 1, firstOwnerSequence = 1): PropertyRecord[] {
        this.ownerSequence = firstOwnerSequence;
        this.uprnSequence = 900000000000 + (this.seed % 9000) * 100000;
        this.ownerPool = [];
        const records: PropertyRecord[] = [];
        for (let i = 0; i < count; i++) {
            const reference = formatter.propertyReference(firstPropertySequence + i);
            // Roughly 8% of listings are a re-listing of an address marketed earlier.
            if (i > 10 && this.random.chance(8)) {
                const previousIndex = this.random.int(0, i - 1);
                records.push(this.relist(records[previousIndex], reference, formatter));
                records[previousIndex] = this.closeOut(records[previousIndex]);
                continue;
            }
            records.push(this.listing(reference, this.address(), formatter));
        }
        return records;
    }

    /**
     * The same physical addresses for several providers, each with its own
     * identifiers, owner references and (via its formatter) address format.
     */
    overlapping(count: number, formatters: Record<string, CrmFormatter>): Record<string, PropertyRecord[]> {
        this.uprnSequence = 900000000000 + (this.seed % 9000) * 100000;
        const addresses: AddressRecord[] = [];
        const people: OwnerRecord[] = [];
        for (let i = 0; i < count; i++) {
            addresses.push(this.address());
            people.push(this.random.chance(85) ? this.person() : this.organisation());
        }
        const result: Record<string, PropertyRecord[]> = {};
        Object.entries(formatters).forEach(([key, formatter], providerIndex) => {
            this.ownerSequence = 500 + providerIndex * 1000;
            result[key] = addresses.map((address, i) => {
                const copy = { ...address };
                // Not every CRM holds the UPRN, and some leave the county out.
                if (this.random.chance(35)) copy.uprn = null;
                if (this.random.chance(25)) copy.county = null;
                const record = this.listing(formatter.propertyReference(5000 + i + providerIndex * 7), copy, formatter, false);
                const owner = { ...people[i] };
                owner.externalReference = formatter.ownerReference(this.ownerSequence++);
                owner.isVendor = isSales(record.status) || record.askingPrice !== null;
                owner.isLandlord = !owner.isVendor;
                owner.isPrimaryContact = true;
                record.owners = [owner];
                return record;
            });
        });
        return result;
    }

    private listing(
        reference: string,
        address: AddressRecord,
        formatter: CrmFormatter,
        withOwners = true,
        notBefore: Date | null = null,
    ): PropertyRecord {
        const type = this.propertyType(address);
        const market = this.random.chance(60) ? 'sales' : 'lettings';
        const status = this.status(market);
        const bedrooms = this.bedrooms(type);
        const price = this.price(type, bedrooms, this.townPrice(address.town));
        const created = withSecondsZeroed(this.random.dateBetween(notBefore ?? EARLIEST, LATEST_CREATED));
        const listed = status === 'valuation' ? null : startOfDay(addDays(created, this.random.int(0, 21)));
        const updated = withSecondsZeroed(this.random.dateBetween(created, LATEST_UPDATED));
        const isLetting = market === 'lettings';
        const weekly = isLetting && this.random.chance(10);
        const rent = Math.round((price * 0.0045) / 25) * 25;

        const record: PropertyRecord = {
            externalReference: reference,
            address,
            status,
            externalStatus: null,
            propertyType: type,
            bedrooms,
            bathrooms: this.random.chance(90) ? Math.max(1, Math.min(4, Math.floor(bedrooms / 2) + this.random.int(0, 1))) : null,
            tenure: this.tenure(type, isLetting),
            askingPrice: isLetting ? null : price,
            rentalPrice: isLetting ? (weekly ? Math.round((rent * 12) / 52) : rent) : null,
            rentFrequency: isLetting ? (weekly ? 'pw' : 'pcm') : null,
            summary: this.summary(type, bedrooms, address),
            listedAt: listed,
            createdAt: created,
            updatedAt: updated,
            owners: [],
            raw: {},
        };
        if (withOwners) record.owners = this.owners(market, formatter);
        return record;
    }

    /** A new listing for the same physical address, created after the earlier one. */
    private relist(previous: PropertyRecord, reference: string, formatter: CrmFormatter): PropertyRecord {
        let notBefore = addMonths(previous.createdAt ?? EARLIEST, 3);
        if (notBefore > LATEST_RELIST) notBefore = LATEST_RELIST;
        const record = this.listing(reference, { ...previous.address }, formatter, true, notBefore);
        record.propertyType = previous.propertyType;
        record.bedrooms = previous.bedrooms;
        record.tenure = previous.tenure ?? record.tenure;
        return record;
    }

    /** An earlier listing of a re-listed address has finished: sold, let or withdrawn. */
    private closeOut(record: PropertyRecord): PropertyRecord {
        record.status =
            isLettings(record.status) || record.rentalPrice !== null
                ? this.random.pick<PropertyStatus>(['let', 'withdrawn'])
                : this.random.pick<PropertyStatus>(['sold', 'withdrawn']);
        record.listedAt ??= record.createdAt ? startOfDay(addDays(record.createdAt, 7)) : null;
        return record;
    }

    private address(): AddressRecord {
        const [town, county, area] = this.random.pick(TOWNS);
        const street = `${this.random.pick(STREET_NAMES)} ${this.random.pick(STREET_SUFFIXES)}`;
        const isFlatAddress = this.random.chance(35);
        const hasHouseName = !isFlatAddress && this.random.chance(8);
        const flatNumber = isFlatAddress ? String(this.random.int(1, 40)) : null;
        const buildingName = isFlatAddress
            ? `${this.random.pick(STREET_NAMES)} ${this.random.pick(BLOCK_SUFFIXES)}`
            : hasHouseName
              ? this.random.pick(HOUSE_NAMES)
              : null;
        const buildingNumber = hasHouseName || (isFlatAddress && this.random.chance(40)) ? null : String(this.random.int(1, 220));
        const locality = this.random.chance(12) ? this.random.pick(LOCALITIES) : null;
        const countyValue = this.random.chance(85) ? county : null;
        const postcode = `${area}${this.random.int(1, 28)} ${this.random.int(1, 9)}${(this.random.letter() + this.random.letter()).toUpperCase()}`;
        const uprn = this.random.chance(85) ? String(this.uprnSequence++) : null;
        return addressRecord({
            flat_number: flatNumber,
            building_name: buildingName,
            building_number: buildingNumber,
            street,
            locality,
            town,
            county: countyValue,
            postcode,
            uprn,
        });
    }

    private propertyType(address: AddressRecord): PropertyType {
        if (address.flat_number !== null) return this.random.pick<PropertyType>(['flat', 'flat', 'flat', 'flat', 'maisonette', 'studio']);
        return this.random.pick<PropertyType>([
            'terraced', 'terraced', 'terraced', 'semi_detached', 'semi_detached', 'semi_detached',
            'detached', 'detached', 'end_of_terrace', 'bungalow', 'cottage',
        ]); // prettier-ignore
    }

    private status(market: string): PropertyStatus {
        const weights: [PropertyStatus, number][] =
            market === 'sales'
                ? [['valuation', 5], ['for_sale', 35], ['under_offer', 10], ['sold_stc', 15], ['sold', 25], ['withdrawn', 10]]
                : [['to_let', 35], ['let_agreed', 15], ['let', 40], ['withdrawn', 10]]; // prettier-ignore
        let roll = this.random.int(1, 100);
        for (const [status, weight] of weights) {
            roll -= weight;
            if (roll <= 0) return status;
        }
        return 'withdrawn';
    }

    private bedrooms(type: PropertyType): number {
        switch (type) {
            case 'studio':
                return 0;
            case 'flat':
            case 'maisonette':
                return this.random.int(1, 3);
            case 'detached':
                return this.random.int(3, 6);
            case 'bungalow':
            case 'cottage':
                return this.random.int(2, 4);
            default:
                return this.random.int(2, 5);
        }
    }

    private townPrice(town: string | null): number {
        return TOWNS.find(([name]) => name === town)?.[3] ?? 280000;
    }

    private price(type: PropertyType, bedrooms: number, townPrice: number): number {
        const factors: Record<PropertyType, number> = {
            studio: 0.45, flat: 0.55, maisonette: 0.55, terraced: 0.8, end_of_terrace: 0.85,
            semi_detached: 1.0, bungalow: 1.0, cottage: 1.1, detached: 1.5, other: 1.0,
        }; // prettier-ignore
        const price = townPrice * factors[type] * (0.75 + Math.max(bedrooms, 1) * 0.12) * this.random.float(0.85, 1.2);
        return Math.round(price / 5000) * 5000;
    }

    private tenure(type: PropertyType, isLetting: boolean): Tenure | null {
        if (isLetting && this.random.chance(40)) return null; // Lettings records often omit tenure.
        return isFlat(type)
            ? this.random.chance(80)
                ? 'leasehold'
                : this.random.pick<Tenure>(['share_of_freehold', 'commonhold'])
            : this.random.chance(95)
              ? 'freehold'
              : 'leasehold';
    }

    private summary(type: PropertyType, bedrooms: number, address: AddressRecord): string | null {
        if (this.random.chance(15)) return null;
        const size = bedrooms === 0 ? 'A' : `A ${bedrooms} bedroom`;
        return `${size} ${PROPERTY_TYPES[type].toLowerCase()} in ${address.town}, ${this.random.pick(FEATURES)}.`;
    }

    private owners(market: string, formatter: CrmFormatter): OwnerRecord[] {
        const roll = this.random.int(1, 100);
        if (roll <= 3) return []; // Some CRM records arrive without owners.
        const isLetting = market === 'lettings';
        const owners: OwnerRecord[] = [];
        // Portfolio landlords: lettings often reuse an existing landlord; a few sales are
        // landlords selling one of their properties, making them both vendor and landlord.
        const candidates = this.ownerPool.filter((entry) => entry.market === 'lettings');
        if (candidates.length && this.random.chance(isLetting ? 40 : 12)) {
            owners.push({ ...this.random.pick(candidates).owner });
        } else if (roll <= 8 || (isLetting && roll <= 15)) {
            owners.push(this.withReference(this.organisation(), formatter));
        } else {
            owners.push(this.withReference(this.person(), formatter));
            if (this.random.chance(25)) owners.push(this.withReference(this.person(owners[0].lastName), formatter));
        }
        // Occasionally a tenanted property is sold with the tenant in situ: same owner, both roles.
        const tenantInSitu = !isLetting && this.random.chance(6);
        owners.forEach((owner, index) => {
            owner.isVendor = !isLetting;
            owner.isLandlord = isLetting || tenantInSitu;
            owner.isPrimaryContact = index === 0;
            if (!this.ownerPool.some((entry) => entry.owner.externalReference === owner.externalReference)) {
                this.ownerPool.push({ owner: { ...owner }, market });
            }
        });
        return owners;
    }

    private withReference(owner: OwnerRecord, formatter: CrmFormatter): OwnerRecord {
        owner.externalReference = formatter.ownerReference(this.ownerSequence++);
        return owner;
    }

    private person(lastName: string | null = null): OwnerRecord {
        const female = this.random.chance(50);
        const first = this.random.pick(female ? FIRST_NAMES_FEMALE : FIRST_NAMES_MALE);
        const last = lastName ?? this.random.pick(LAST_NAMES);
        const slug = `${first}.${last}`.toLowerCase().replace(/[^a-z.]/g, '');
        return ownerRecord({
            ownerType: 'individual',
            title: this.random.chance(85) ? this.random.pick(female ? ['Mrs', 'Ms', 'Miss', 'Dr'] : ['Mr', 'Mr', 'Mr', 'Dr']) : null,
            firstName: first,
            lastName: last,
            email: this.random.chance(85) ? `${slug}${this.random.int(1, 999)}@${this.random.pick(EMAIL_DOMAINS)}` : null,
            phone: this.random.chance(50) ? fictionalPhone(this.random.int(0, 999)) : null,
            mobile: this.random.chance(80) ? fictionalMobile(this.random.int(0, 999)) : null,
        });
    }

    private organisation(): OwnerRecord {
        const surname = this.random.pick(LAST_NAMES);
        const name = `${surname} ${this.random.pick(ORGANISATIONS)}`;
        return ownerRecord({
            ownerType: 'organisation',
            organisationName: name,
            email: `lettings@${surname.toLowerCase().replace(/[^a-z]/g, '')}-${this.random.int(1, 99)}.${this.random.pick(EMAIL_DOMAINS)}`,
            phone: fictionalPhone(this.random.int(0, 999)),
        });
    }
}
