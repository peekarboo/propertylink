import { db, toDbDate } from '../db/database.js';
import { FLAT_TYPES, PROPERTY_STATUSES, PROPERTY_TYPES, type PropertyStatus, type PropertyType } from '../domain/enums.js';
import { activityResources, importResources } from '../http/resources.js';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** Live statistics for one company's dashboard. All figures come from the database. */
export function dashboardSummary(companyId: number) {
    const count = (sql: string, params: unknown[] = []) => Number(db().value(sql, [companyId, ...params] as never) ?? 0);
    const vendors = 'id IN (SELECT owner_id FROM ownerships WHERE is_vendor = 1)';
    const landlords = 'id IN (SELECT owner_id FROM ownerships WHERE is_landlord = 1)';

    const statusCounts = new Map(
        db()
            .all('SELECT status, COUNT(*) AS n FROM properties WHERE company_id = ? GROUP BY status', [companyId])
            .map((r) => [r.status, Number(r.n)]),
    );
    const typeCounts = new Map(
        db()
            .all('SELECT property_type, COUNT(*) AS n FROM properties WHERE company_id = ? GROUP BY property_type', [companyId])
            .map((r) => [r.property_type ?? '', Number(r.n)]),
    );

    let flats = 0;
    let houses = 0;
    for (const [type, n] of typeCounts) {
        if (FLAT_TYPES.includes(type as PropertyType)) flats += n;
        else if (type !== 'other' && type !== '') houses += n;
    }

    const thirtyDaysAgo = toDbDate(new Date(Date.now() - 30 * 86_400_000));
    return {
        totals: {
            properties: count('SELECT COUNT(*) FROM properties WHERE company_id = ?'),
            addresses: count('SELECT COUNT(*) FROM addresses WHERE company_id = ?'),
            owners: count('SELECT COUNT(*) FROM owners WHERE company_id = ?'),
            vendors: count(`SELECT COUNT(*) FROM owners WHERE company_id = ? AND ${vendors}`),
            landlords: count(`SELECT COUNT(*) FROM owners WHERE company_id = ? AND ${landlords}`),
            vendor_and_landlord: count(`SELECT COUNT(*) FROM owners WHERE company_id = ? AND ${vendors} AND ${landlords}`),
            multi_property_owners: count(
                'SELECT COUNT(*) FROM owners WHERE company_id = ? AND (SELECT COUNT(*) FROM ownerships o WHERE o.owner_id = owners.id) > 1',
            ),
            activities_30_days: count('SELECT COUNT(*) FROM property_activities WHERE company_id = ? AND event_date >= ?', [thirtyDaysAgo]),
            imports: count('SELECT COUNT(*) FROM data_imports WHERE company_id = ?'),
        },
        statuses: Object.entries(PROPERTY_STATUSES).map(([value, label]) => ({
            value,
            label,
            count: statusCounts.get(value as PropertyStatus) ?? 0,
        })),
        types: Object.entries(PROPERTY_TYPES)
            .map(([value, label]) => ({ value, label, count: typeCounts.get(value) ?? 0 }))
            .filter((row) => row.count > 0),
        houses_vs_flats: { flats, houses },
        averages: {
            asking_price: Math.trunc(
                Number(
                    db().value("SELECT AVG(asking_price) FROM properties WHERE company_id = ? AND status IN ('for_sale', 'under_offer')", [
                        companyId,
                    ]) ?? 0,
                ),
            ),
            monthly_rent: Math.trunc(
                Number(
                    db().value("SELECT AVG(rental_price) FROM properties WHERE company_id = ? AND status = 'to_let' AND rent_frequency = 'monthly'", [
                        companyId,
                    ]) ?? 0,
                ),
            ),
        },
        listings_by_month: listingsByMonth(companyId),
    };
}

/** New listings per month for the last 12 months (by listing creation date). */
function listingsByMonth(companyId: number) {
    const today = new Date();
    const start = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - 11, 1));
    const counts = new Map(
        db()
            .all(
                "SELECT strftime('%Y-%m', created_at) AS month, COUNT(*) AS n FROM properties WHERE company_id = ? AND created_at >= ? GROUP BY month",
                [companyId, toDbDate(start)],
            )
            .map((r) => [r.month, Number(r.n)]),
    );
    return Array.from({ length: 12 }, (_, offset) => {
        const month = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + offset, 1));
        const key = `${month.getUTCFullYear()}-${String(month.getUTCMonth() + 1).padStart(2, '0')}`;
        return { month: key, label: `${MONTHS[month.getUTCMonth()]} ${String(month.getUTCFullYear()).slice(2)}`, count: counts.get(key) ?? 0 };
    });
}

export function recentActivity(companyId: number, limit = 8) {
    return activityResources(
        db().all('SELECT * FROM property_activities WHERE company_id = ? ORDER BY event_date DESC, id DESC LIMIT ?', [companyId, limit]),
        { property: true },
    );
}

export function recentImports(companyId: number, limit = 5) {
    return importResources(db().all('SELECT * FROM data_imports WHERE company_id = ? ORDER BY created_at DESC, id DESC LIMIT ?', [companyId, limit]));
}
