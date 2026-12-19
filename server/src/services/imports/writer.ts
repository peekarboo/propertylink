import type { OwnerRecord, PropertyRecord } from '../../crm/types.js';
import { ADDRESS_FIELDS } from '../../crm/types.js';
import { db, toDbDate, type Row, type Value } from '../../db/database.js';
import type { ActivityOrigin } from '../activity.js';
import { createAddress, findMatchingAddress, updateAddress } from '../addresses.js';
import { createOwner, createOwnership, insertProperty, updateOwner, updateOwnership, updateProperty } from '../records.js';

export type Outcome = 'created' | 'updated' | 'unchanged';

/** Columns compared to decide whether an import changed a property. */
const PROPERTY_COMPARE = [
    'property_type', 'bedrooms', 'bathrooms', 'tenure', 'asking_price', 'rental_price', 'rent_frequency', 'status',
    'external_status', 'summary', 'listed_at', 'external_created_at', 'external_updated_at', 'address_id',
] as const; // prettier-ignore

const OWNER_COMPARE = ['owner_type', 'title', 'first_name', 'last_name', 'organisation_name', 'email', 'phone', 'mobile'] as const;

const dateValue = (value: Date | null) => (value ? toDbDate(value) : null);

function differs(current: Row, next: Record<string, Value>, keys: readonly string[]): boolean {
    return keys.some((key) => key in next && (current[key] ?? null) !== (next[key] ?? null));
}

/**
 * Creates or updates a listing, its address, owners and ownership roles from a
 * validated record, keyed on the provider-specific external identifiers.
 */
export class RecordWriter {
    stats: Record<string, number> = {};

    constructor(private importRow: Row) {}

    write(record: PropertyRecord): { outcome: Outcome; property: Row } {
        return db().transaction(() => {
            const imp = this.importRow;
            const provider = imp.provider as string;
            let property = db().get('SELECT * FROM properties WHERE company_id = ? AND source_provider = ? AND external_reference = ?', [
                imp.company_id,
                provider,
                record.externalReference,
            ]);
            const isNew = !property;
            const address = this.resolveAddress(record);
            const values: Record<string, Value> = {
                property_type: record.propertyType,
                bedrooms: record.bedrooms,
                bathrooms: record.bathrooms,
                tenure: record.tenure,
                asking_price: record.askingPrice,
                rental_price: record.rentalPrice,
                rent_frequency: record.rentFrequency,
                status: record.status,
                external_status: record.externalStatus,
                summary: record.summary,
                listed_at: dateValue(record.listedAt),
                external_created_at: dateValue(record.createdAt),
                external_updated_at: dateValue(record.updatedAt),
                address_id: address.id,
            };
            const bookkeeping = { crm_connection_id: imp.crm_connection_id, source_import_id: imp.id, source_data: JSON.stringify(record.raw) };
            const origin: ActivityOrigin = {
                source: provider,
                crmConnectionId: imp.crm_connection_id,
                dataImportId: imp.id,
                userId: imp.user_id,
                eventDate: isNew ? record.createdAt : record.updatedAt,
            };

            let changed = isNew;
            if (property) {
                changed = differs(property, values, PROPERTY_COMPARE);
                property = updateProperty(property, { ...values, ...bookkeeping }, origin);
            } else {
                property = insertProperty(
                    {
                        ...values,
                        ...bookkeeping,
                        company_id: imp.company_id,
                        source_provider: provider,
                        external_reference: record.externalReference,
                    },
                    origin,
                );
            }
            const ownersChanged = this.syncOwners(property, record.owners, origin, isNew);
            return { outcome: isNew ? 'created' : changed || ownersChanged ? 'updated' : 'unchanged', property };
        });
    }

    /** Reuse an existing address when the UPRN, or failing that the exact address key, matches. */
    private resolveAddress(record: PropertyRecord): Row {
        const attributes = record.address;
        const address = findMatchingAddress(this.importRow.company_id, attributes);
        if (!address) {
            this.bump('addresses_created');
            return createAddress(this.importRow.company_id, attributes);
        }
        // Fill in details the stored address is missing, without overwriting known values with blanks.
        const missing: Record<string, string> = {};
        for (const key of ADDRESS_FIELDS) {
            const value = attributes[key];
            if (value !== null && value !== '' && (address[key] === null || address[key] === '')) missing[key] = value;
        }
        this.bump('addresses_matched');
        return Object.keys(missing).length ? updateAddress(address, missing) : address;
    }

    private syncOwners(property: Row, owners: OwnerRecord[], origin: ActivityOrigin, isNewProperty: boolean): boolean {
        const imp = this.importRow;
        let changed = false;
        const keep: number[] = [];
        for (const record of owners) {
            const values: Record<string, Value> = { owner_type: record.ownerType };
            const attributes: Record<string, string | null> = {
                title: record.title,
                first_name: record.firstName,
                last_name: record.lastName,
                organisation_name: record.organisationName,
                email: record.email,
                phone: record.phone,
                mobile: record.mobile,
            };
            for (const [key, value] of Object.entries(attributes)) if (value !== null) values[key] = value;
            const bookkeeping = { crm_connection_id: imp.crm_connection_id, source_import_id: imp.id };

            let owner = db().get('SELECT * FROM owners WHERE company_id = ? AND source_provider = ? AND external_reference = ?', [
                imp.company_id,
                imp.provider,
                record.externalReference,
            ]);
            if (owner) {
                if (differs(owner, values, OWNER_COMPARE)) {
                    this.bump('owners_updated');
                    changed = true;
                }
                owner = updateOwner(owner, { ...values, ...bookkeeping });
            } else {
                this.bump('owners_created');
                owner = createOwner(imp.company_id, {
                    ...values,
                    ...bookkeeping,
                    source_provider: imp.provider,
                    external_reference: record.externalReference,
                });
            }
            keep.push(owner.id);

            const roles = {
                is_vendor: record.isVendor ? 1 : 0,
                is_landlord: record.isLandlord ? 1 : 0,
                is_primary_contact: record.isPrimaryContact ? 1 : 0,
            };
            const ownership = db().get('SELECT * FROM ownerships WHERE property_id = ? AND owner_id = ?', [property.id, owner.id]);
            if (!ownership) {
                this.bump('ownerships_created');
                if (!isNewProperty) changed = true;
                createOwnership(imp.company_id, { property_id: property.id, owner_id: owner.id, source_provider: imp.provider, ...roles }, origin);
            } else if (differs(ownership, roles, Object.keys(roles))) {
                changed = true;
                updateOwnership(ownership, roles, origin);
            }
        }
        // Ownerships that came from this provider but are no longer in the CRM record are removed.
        const removed = db().run(
            `DELETE FROM ownerships WHERE property_id = ? AND source_provider = ?${keep.length ? ` AND owner_id NOT IN (${keep.map(() => '?').join(', ')})` : ''}`,
            [property.id, imp.provider, ...keep],
        ).changes;
        if (removed) this.bump('ownerships_removed', removed);
        return changed || removed > 0;
    }

    private bump(key: string, by = 1): void {
        this.stats[key] = (this.stats[key] ?? 0) + by;
    }
}
