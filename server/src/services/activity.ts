import { db, now, toDbDate, type Row } from '../db/database.js';
import { ACTIVITY_TYPES, milestoneFor, PROPERTY_STATUSES, type ActivityType, type PropertyStatus } from '../domain/enums.js';
import { ulid } from '../domain/ids.js';

/**
 * Where a change comes from, so the activity recorded for it carries the right
 * source ("manual" or the CRM provider), connection, import and user.
 */
export interface ActivityOrigin {
    source: string;
    crmConnectionId?: number | null;
    dataImportId?: number | null;
    userId?: number | null;
    eventDate?: Date | null;
}

export const manual = (userId: number | null = null): ActivityOrigin => ({ source: 'manual', userId });

export function recordActivity(
    property: Row,
    type: ActivityType,
    origin: ActivityOrigin,
    metadata: Record<string, unknown> = {},
    description: string | null = null,
    eventDate: Date | null = null,
): Row {
    const id = db().insert('property_activities', {
        public_id: ulid(),
        company_id: property.company_id,
        property_id: property.id,
        crm_connection_id: origin.crmConnectionId ?? null,
        data_import_id: origin.dataImportId ?? null,
        user_id: origin.userId ?? null,
        event_type: type,
        event_date: toDbDate(eventDate ?? origin.eventDate ?? new Date()),
        source: origin.source,
        description: description ?? ACTIVITY_TYPES[type],
        metadata: Object.keys(metadata).length ? JSON.stringify(metadata) : null,
        created_at: now(),
        updated_at: now(),
    });
    return db().get('SELECT * FROM property_activities WHERE id = ?', [id])!;
}

const compact = (values: Record<string, unknown>) => Object.fromEntries(Object.entries(values).filter(([, v]) => v !== null && v !== undefined));

/** Activity for a newly created listing: "created" plus the milestone its status implies. */
export function recordPropertyCreated(property: Row, origin: ActivityOrigin): void {
    recordActivity(
        property,
        'property_created',
        origin,
        compact({
            external_reference: property.external_reference,
            status: property.status,
            asking_price: property.asking_price,
            rental_price: property.rental_price,
        }),
    );
    recordMilestone(property, property.status, origin);
}

/** Activity for an updated listing: price and status changes, and status milestones. */
export function recordPropertyChanges(before: Row, after: Row, origin: ActivityOrigin): void {
    if (before.asking_price !== after.asking_price) {
        recordActivity(after, 'asking_price_changed', origin, { from: before.asking_price, to: after.asking_price });
    }
    if (before.status !== after.status) {
        const fromLabel = before.status ? PROPERTY_STATUSES[before.status as PropertyStatus] : 'none';
        recordActivity(
            after,
            'status_changed',
            origin,
            { from: before.status, to: after.status },
            `Status changed from ${fromLabel} to ${PROPERTY_STATUSES[after.status as PropertyStatus]}`,
        );
        recordMilestone(after, after.status, origin);
    }
}

function recordMilestone(property: Row, status: PropertyStatus, origin: ActivityOrigin): void {
    const milestone = milestoneFor(status);
    if (!milestone) return;
    recordActivity(
        property,
        milestone,
        origin,
        compact({
            asking_price: milestone === 'listed_for_sale' ? property.asking_price : null,
            rental_price: milestone === 'listed_for_rent' ? property.rental_price : null,
        }),
    );
}

/** Vendor / landlord association activity when an ownership gains a role. */
export function recordRoles(ownership: Row, vendor: boolean, landlord: boolean, origin: ActivityOrigin): void {
    if (!vendor && !landlord) return;
    const property = db().get('SELECT * FROM properties WHERE id = ?', [ownership.property_id]);
    const owner = db().get('SELECT public_id, display_name FROM owners WHERE id = ?', [ownership.owner_id]);
    if (!property || !owner) return;
    const metadata = { owner_id: owner.public_id, owner_name: owner.display_name };
    if (vendor) recordActivity(property, 'vendor_associated', origin, metadata, `${owner.display_name} associated as vendor`);
    if (landlord) recordActivity(property, 'landlord_associated', origin, metadata, `${owner.display_name} associated as landlord`);
}
