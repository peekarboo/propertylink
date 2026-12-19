import { Random } from '../crm/synthetic/random.js';
import { ownerDisplayName, type CrmFormatter, type OwnerRecord, type PropertyRecord } from '../crm/types.js';
import { db, toDbDate, type Row } from '../db/database.js';
import { ACTIVITY_TYPES, isLettings, PROPERTY_STATUSES, type ActivityType, type PropertyStatus } from '../domain/enums.js';
import { ulid } from '../domain/ids.js';
import { formatPostcode, normalisePostcode } from '../domain/postcode.js';
import { matchKeyFor } from '../services/addresses.js';

const DAY = 86_400_000;

/**
 * Bulk-writes a synthetic portfolio for seeding. It writes rows directly in one
 * transaction (rather than through the importer) so thousands of properties seed
 * quickly, and builds a plausible activity history for every listing.
 */
export class PortfolioWriter {
    private random: Random;

    constructor(
        private company: Row,
        private connection: Row | null,
        private formatter: CrmFormatter,
        seed: number,
    ) {
        this.random = new Random(seed);
    }

    write(records: PropertyRecord[]) {
        const provider: string | null = this.connection?.provider ?? null;
        const stats = { addresses: 0, properties: 0, owners: 0, ownerships: 0, activities: 0 };
        const fallback = new Date();

        db().transaction(() => {
            const addressIds = new Map<string, number>();
            const ownerIds = new Map<string, number>();

            for (const record of records) {
                const created = record.createdAt ?? fallback;
                const updated = record.updatedAt ?? fallback;

                // Addresses: one per physical place (UPRN, or exact address key when there is no UPRN).
                const attributes = record.address;
                const matchKey = matchKeyFor(attributes);
                const key = attributes.uprn ? `u:${attributes.uprn}` : `k:${matchKey}`;
                let addressId = addressIds.get(key);
                if (addressId === undefined) {
                    addressId = db().insert('addresses', {
                        public_id: ulid(),
                        company_id: this.company.id,
                        ...attributes,
                        postcode: formatPostcode(attributes.postcode),
                        postcode_normalised: normalisePostcode(attributes.postcode),
                        match_key: matchKey,
                        country: 'GB',
                        created_at: toDbDate(created),
                        updated_at: toDbDate(updated),
                    });
                    addressIds.set(key, addressId);
                    stats.addresses++;
                }

                // Owners: one per external reference.
                for (const owner of record.owners) {
                    if (owner.externalReference && !ownerIds.has(owner.externalReference)) {
                        ownerIds.set(owner.externalReference, db().insert('owners', this.ownerRow(owner, provider, created)));
                        stats.owners++;
                    }
                }

                const propertyId = db().insert('properties', {
                    public_id: ulid(),
                    company_id: this.company.id,
                    address_id: addressId,
                    crm_connection_id: this.connection?.id ?? null,
                    source_provider: provider,
                    external_reference: record.externalReference,
                    property_type: record.propertyType,
                    bedrooms: record.bedrooms,
                    bathrooms: record.bathrooms,
                    tenure: record.tenure,
                    asking_price: record.askingPrice,
                    rental_price: record.rentalPrice,
                    rent_frequency: record.rentFrequency,
                    status: record.status,
                    external_status: null,
                    summary: record.summary,
                    listed_at: record.listedAt ? toDbDate(record.listedAt) : null,
                    external_created_at: record.createdAt ? toDbDate(record.createdAt) : null,
                    external_updated_at: record.updatedAt ? toDbDate(record.updatedAt) : null,
                    source_data: JSON.stringify(this.formatter.toNative(record)),
                    created_at: toDbDate(created),
                    updated_at: toDbDate(updated),
                });
                stats.properties++;

                for (const owner of record.owners) {
                    const started = new Date(created);
                    started.setUTCFullYear(started.getUTCFullYear() - this.random.int(1, 15));
                    db().insert('ownerships', {
                        public_id: ulid(),
                        company_id: this.company.id,
                        property_id: propertyId,
                        owner_id: ownerIds.get(owner.externalReference!)!,
                        is_vendor: owner.isVendor ? 1 : 0,
                        is_landlord: owner.isLandlord ? 1 : 0,
                        is_primary_contact: owner.isPrimaryContact ? 1 : 0,
                        ownership_share: record.owners.length > 1 ? Math.round((100 / record.owners.length) * 100) / 100 : 100,
                        started_at: started.toISOString().slice(0, 10),
                        ended_at: null,
                        source_provider: provider,
                        created_at: toDbDate(created),
                        updated_at: toDbDate(created),
                    });
                    stats.ownerships++;
                }

                for (const [type, date, metadata, description] of this.history(record)) {
                    db().insert('property_activities', {
                        public_id: ulid(date.getTime()),
                        company_id: this.company.id,
                        property_id: propertyId,
                        crm_connection_id: this.connection?.id ?? null,
                        data_import_id: null,
                        user_id: null,
                        event_type: type,
                        event_date: toDbDate(date),
                        source: provider ?? 'manual',
                        description: description ?? ACTIVITY_TYPES[type],
                        metadata: Object.keys(metadata).length ? JSON.stringify(metadata) : null,
                        created_at: toDbDate(date),
                        updated_at: toDbDate(date),
                    });
                    stats.activities++;
                }
            }
        });
        return stats;
    }

    private ownerRow(owner: OwnerRecord, provider: string | null, created: Date) {
        return {
            public_id: ulid(),
            company_id: this.company.id,
            crm_connection_id: this.connection?.id ?? null,
            source_provider: provider,
            external_reference: owner.externalReference,
            owner_type: owner.ownerType,
            title: owner.title,
            first_name: owner.firstName,
            last_name: owner.lastName,
            organisation_name: owner.organisationName,
            display_name: ownerDisplayName(owner) || 'Unnamed owner',
            email: owner.email,
            phone: owner.phone,
            mobile: owner.mobile,
            created_at: toDbDate(created),
            updated_at: toDbDate(created),
        };
    }

    /** A plausible event history consistent with the listing's current status. */
    private history(record: PropertyRecord): [ActivityType, Date, Record<string, unknown>, string | null][] {
        const created = record.createdAt ?? new Date(Date.now() - 365 * DAY);
        const end = record.updatedAt && record.updatedAt > created ? record.updatedAt : new Date(created.getTime() + 30 * DAY);
        const events: [ActivityType, Date, Record<string, unknown>, string | null][] = [];
        const add = (type: ActivityType, date: Date, metadata: Record<string, unknown> = {}, description: string | null = null) =>
            events.push([type, date, metadata, description]);
        const minutes = (n: number) => new Date(created.getTime() + n * 60_000);
        const label = (status: PropertyStatus) => PROPERTY_STATUSES[status];

        add('property_created', created, record.externalReference ? { external_reference: record.externalReference } : {});
        for (const owner of record.owners) {
            const name = ownerDisplayName(owner);
            const meta = { owner_name: name, owner_reference: owner.externalReference };
            if (owner.isVendor) add('vendor_associated', minutes(5), meta, `${name} associated as vendor`);
            if (owner.isLandlord) add('landlord_associated', minutes(6), meta, `${name} associated as landlord`);
        }

        const status = record.status;
        if (status === 'valuation') return events;
        const isLetting = record.rentalPrice !== null || isLettings(status);
        let listed: Date;
        if (record.listedAt) {
            listed = new Date(record.listedAt);
            listed.setUTCHours(9, 0, 0, 0);
        } else {
            listed = new Date(created.getTime() + DAY);
        }
        const path: PropertyStatus[] = isLetting ? ['to_let', 'let_agreed', 'let'] : ['for_sale', 'under_offer', 'sold_stc', 'sold'];
        add(
            isLetting ? 'listed_for_rent' : 'listed_for_sale',
            listed,
            isLetting ? { rental_price: record.rentalPrice } : { asking_price: record.askingPrice },
        );

        // A price reduction on a share of sales listings.
        if (!isLetting && record.askingPrice && this.random.int(1, 100) <= 30) {
            const original = Math.round((record.askingPrice * (1 + this.random.int(2, 6) / 100)) / 5000) * 5000;
            events[events.length - 1][2].asking_price = original;
            add('asking_price_changed', this.between(listed, end, 0.3), { from: original, to: record.askingPrice });
        }

        const target = status === 'withdrawn' ? this.random.int(0, isLetting ? 0 : 1) : Math.max(0, path.indexOf(status as PropertyStatus));
        let previous: PropertyStatus = path[0];
        for (let step = 1; step <= target; step++) {
            const date = this.between(listed, end, 0.35 + (0.6 * step) / path.length);
            add('status_changed', date, { from: previous, to: path[step] }, `Status changed from ${label(previous)} to ${label(path[step])}`);
            if (path[step] === 'sold') add('property_sold', date, { price: record.askingPrice });
            else if (path[step] === 'let') add('property_let', date, { rent: record.rentalPrice });
            previous = path[step];
        }
        if (status === 'withdrawn') {
            add('status_changed', end, { from: previous, to: 'withdrawn' }, `Status changed from ${label(previous)} to Withdrawn`);
            add('property_withdrawn', end);
        }
        return events;
    }

    private between(from: Date, to: Date, fraction: number): Date {
        const span = Math.max(0, to.getTime() - from.getTime());
        return new Date(from.getTime() + Math.floor((span * Math.min(1, Math.max(0, fraction))) / 1000) * 1000);
    }
}
