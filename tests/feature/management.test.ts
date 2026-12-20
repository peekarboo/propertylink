import { beforeEach, describe, expect, test } from 'vitest';
import { fictionalPhone } from '../../server/src/crm/synthetic/portfolio.js';
import { db, type Row } from '../../server/src/db/database.js';
import { count, fresh, makeCompany, makeLettingProperty, makeOwner, makeOwnership, makeProperty, makeUser } from '../support/factories.js';
import { Browser } from '../support/http.js';

let company: Row, user: Row, browser: Browser;

beforeEach(async () => {
    company = makeCompany();
    user = makeUser(company);
    browser = await Browser.as(user);
});

const address = { building_number: '12', street: 'Orchard Way', town: 'York', postcode: 'yo1 7ab' };
const activityTypes = (property: Row) =>
    db()
        .all('SELECT event_type FROM property_activities WHERE property_id = ?', [property.id])
        .map((a) => a.event_type);

describe('properties', () => {
    test('a property is created with a new address', async () => {
        const res = await browser.post('/properties', {
            address,
            property_type: 'semi_detached',
            bedrooms: 3,
            status: 'for_sale',
            asking_price: 285000,
        });
        expect(res.status).toBe(303);
        expect(await browser.errors()).toEqual({});
        const property = db().get('SELECT * FROM properties')!;
        const stored = db().get('SELECT * FROM addresses WHERE id = ?', [property.address_id])!;
        expect(property.company_id).toBe(company.id);
        expect(stored.postcode).toBe('YO1 7AB');
        expect(res.headers.location).toBe(`/properties/${property.public_id}`);
        const { page } = await browser.visit(res.headers.location);
        expect(page.props.property.address.single_line).toContain('12 Orchard Way');
    });

    test('a second listing at the same address reuses the address', async () => {
        await browser.post('/properties', { address, status: 'for_sale', asking_price: 250000 });
        await browser.post('/properties', { address, status: 'to_let', rental_price: 1100, rent_frequency: 'pcm' });
        expect(count('addresses')).toBe(1);
        expect(count('properties')).toBe(2);
    });

    test('form input (strings) is accepted', async () => {
        await browser.post('/properties', { address, status: 'for_sale', asking_price: '250000', bedrooms: '3', bathrooms: '' });
        expect(await browser.errors()).toEqual({});
        expect(db().get('SELECT asking_price, bedrooms, bathrooms FROM properties')).toEqual({ asking_price: 250000, bedrooms: 3, bathrooms: null });
    });

    test('validation errors are returned', async () => {
        await browser.post('/properties', { address: { town: '', postcode: 'not a postcode' }, status: 'nope', bedrooms: 99, rental_price: 900 });
        const errors = await browser.errors();
        expect(Object.keys(errors).sort()).toEqual(['address.postcode', 'address.street', 'address.town', 'bedrooms', 'rent_frequency', 'status']);
        expect(count('properties')).toBe(0);
    });

    test('updating a property records price and status activity', async () => {
        const property = makeProperty(company, { asking_price: 300000 });
        await browser.patch(`/properties/${property.public_id}`, { asking_price: 290000, status: 'sold_stc' });
        expect(await browser.errors()).toEqual({});
        expect(activityTypes(property)).toEqual(expect.arrayContaining(['property_created', 'asking_price_changed', 'status_changed']));
        const price = db().get("SELECT * FROM property_activities WHERE property_id = ? AND event_type = 'asking_price_changed'", [property.id])!;
        expect(JSON.parse(price.metadata)).toMatchObject({ from: 300000, to: 290000 });
        expect(price.company_id).toBe(company.id);
        expect(price.source).toBe('manual');
        expect(price.user_id).toBe(user.id);
    });

    test('properties are searched, filtered and sorted', async () => {
        const a = makeProperty(company, { bedrooms: 2, asking_price: 200000 });
        const b = makeProperty(company, { bedrooms: 4, asking_price: 450000 });
        makeLettingProperty(company, { bedrooms: 4 });
        db().update('addresses', b.address_id, { street: 'Distinctive Crescent' });

        let { page } = await browser.visit('/properties?search=Distinctive');
        expect(page.props.properties.data.map((p: Row) => p.id)).toEqual([b.public_id]);

        ({ page } = await browser.visit('/properties?status=for_sale&sort=asking_price&direction=asc'));
        expect(page.props.properties.data.map((p: Row) => p.id)).toEqual([a.public_id, b.public_id]);
        expect(page.props.sorting).toMatchObject({ sort: 'asking_price', direction: 'asc' });

        ({ page } = await browser.visit('/properties?min_bedrooms=3'));
        expect(page.props.properties.data).toHaveLength(2);

        ({ page } = await browser.visit('/properties?market=lettings'));
        expect(page.props.properties.data).toHaveLength(1);
    });

    test('unknown sort columns are ignored', async () => {
        makeProperty(company);
        expect((await browser.visit('/properties?sort=password;%20drop%20table&direction=sideways')).status).toBe(200);
    });

    test('lists are paginated', async () => {
        for (let i = 0; i < 12; i++) makeProperty(company);
        const { page } = await browser.visit('/properties?per_page=10&page=2');
        expect(page.props.properties).toMatchObject({ current_page: 2, last_page: 2, per_page: 10, total: 12, from: 11, to: 12 });
        expect(page.props.properties.data).toHaveLength(2);
        expect(page.props.properties.links.at(0).url).toContain('page=1');
    });

    test('the property page shows owners and the activity timeline', async () => {
        const property = makeProperty(company);
        makeOwnership(property);
        const { page } = await browser.visit(`/properties/${property.public_id}`);
        expect(page.component).toBe('properties/Show');
        expect(page.props.property.id).toBe(property.public_id);
        expect(page.props.property.owners).toHaveLength(1);
        expect(page.props.activities.map((a: Row) => a.event_type)).toContain('property_created');
    });

    test('partial reloads only send the requested props', async () => {
        const property = makeProperty(company);
        const res = await browser.agent
            .get(`/properties/${property.public_id}`)
            .set('X-Inertia', 'true')
            .set('X-Inertia-Partial-Component', 'properties/Show')
            .set('X-Inertia-Partial-Data', 'activities');
        expect(Object.keys(res.body.props).sort()).toEqual(['activities', 'errors']);
    });

    test('activity is recorded manually', async () => {
        const property = makeProperty(company);
        await browser.post(`/properties/${property.public_id}/activities`, {
            event_type: 'property_withdrawn',
            description: 'Vendor changed their mind',
        });
        expect(activityTypes(property)).toContain('property_withdrawn');
        await browser.post(`/properties/${property.public_id}/activities`, { event_type: 'made_up' });
        expect((await browser.errors()).event_type).toBeDefined();
    });

    test('the dashboard shows company statistics', async () => {
        for (let i = 0; i < 3; i++) makeProperty(company);
        const other = makeCompany();
        for (let i = 0; i < 5; i++) makeProperty(other);
        const { page } = await browser.visit('/dashboard');
        expect(page.component).toBe('Dashboard');
        expect(page.props.stats.totals.properties).toBe(3);
        makeLettingProperty(company, { rental_price: 1000 });
        makeLettingProperty(company, { rental_price: 1500 });
        expect((await browser.visit('/dashboard')).page.props.stats.averages.monthly_rent).toBe(1250);
        expect(page.props.stats.listings_by_month).toHaveLength(12);
        expect(page.props.recentActivity.length).toBeGreaterThan(0);
    });
});

describe('addresses', () => {
    test('addresses are created, listed and updated', async () => {
        await browser.post('/addresses', { building_name: 'Rose Court', town: 'Bath', postcode: 'ba1 1aa', uprn: '100000000001' });
        expect(await browser.errors()).toEqual({});
        const stored = db().get('SELECT * FROM addresses')!;
        expect(stored.postcode).toBe('BA1 1AA');

        await browser.post('/addresses', { building_number: '1', street: 'High Street', town: 'Bath', postcode: 'BA1 1AB', uprn: '100000000001' });
        expect((await browser.errors()).uprn).toBeDefined();

        await browser.patch(`/addresses/${stored.public_id}`, { town: 'Bristol' });
        expect(fresh('addresses', stored).town).toBe('Bristol');

        const { page } = await browser.visit('/addresses?search=Rose');
        expect(page.props.addresses.data).toHaveLength(1);
        expect((await browser.getJson('/addresses/options?search=Rose')).body.data[0].id).toBe(stored.public_id);
    });
});

describe('owners and roles', () => {
    test('individual and organisation owners are created with validation', async () => {
        await browser.post('/owners', { owner_type: 'individual', first_name: 'Ana' });
        expect((await browser.errors()).last_name).toBeDefined();
        await browser.post('/owners', { owner_type: 'organisation' });
        expect((await browser.errors()).organisation_name).toBeDefined();
        await browser.post('/owners', { owner_type: 'individual', last_name: 'Okafor', email: 'not-an-email' });
        expect((await browser.errors()).email).toBeDefined();
        await browser.post('/owners', { owner_type: 'individual', title: 'Dr', first_name: 'Ana', last_name: 'Okafor', email: 'ana@example.com' });
        expect(await browser.errors()).toEqual({});
        await browser.post('/owners', { owner_type: 'organisation', organisation_name: 'Brook Lettings Ltd' });
        expect(
            db()
                .all('SELECT display_name FROM owners ORDER BY display_name')
                .map((o) => o.display_name),
        ).toEqual(['Brook Lettings Ltd', 'Dr Ana Okafor']);
    });

    test('owners are updated', async () => {
        const owner = makeOwner(company);
        await browser.patch(`/owners/${owner.public_id}`, { phone: fictionalPhone(123) });
        expect(await browser.errors()).toEqual({});
        expect(fresh('owners', owner).phone).toBe(fictionalPhone(123));
    });

    test('vendor and landlord roles belong to each property relationship', async () => {
        const owner = makeOwner(company);
        const house = makeProperty(company);
        const flat = makeLettingProperty(company);
        await browser.post('/ownerships', { property_id: house.public_id, owner_id: owner.public_id, is_vendor: true });
        await browser.post('/ownerships', { property_id: flat.public_id, owner_id: owner.public_id, is_landlord: true });
        expect(await browser.errors()).toEqual({});
        expect(count('ownerships', 'owner_id = ?', [owner.id])).toBe(2);
        expect((await browser.visit('/vendors')).page.props.owners.data).toHaveLength(1);
        expect((await browser.visit('/landlords')).page.props.owners.data).toHaveLength(1);
        const { page } = await browser.visit(`/owners/${owner.public_id}`);
        expect(page.props.roleSummary).toEqual({ vendor: 1, landlord: 1 });
    });

    test('a property can have several owners', async () => {
        const property = makeProperty(company);
        for (const owner of [makeOwner(company), makeOwner(company)]) {
            await browser.post('/ownerships', { property_id: property.public_id, owner_id: owner.public_id, is_vendor: true, ownership_share: 50 });
        }
        expect(count('ownerships', 'property_id = ?', [property.id])).toBe(2);
    });

    test('an ownership needs a role and cannot be duplicated', async () => {
        const property = makeProperty(company);
        const owner = makeOwner(company);
        await browser.post('/ownerships', { property_id: property.public_id, owner_id: owner.public_id });
        expect((await browser.errors()).roles).toBeDefined();
        await browser.post('/ownerships', { property_id: property.public_id, owner_id: owner.public_id, is_vendor: true });
        await browser.post('/ownerships', { property_id: property.public_id, owner_id: owner.public_id, is_landlord: true });
        expect((await browser.errors()).owner_id).toBeDefined();
        expect(count('ownerships')).toBe(1);
    });

    test('associating vendors and landlords is recorded as activity', async () => {
        const property = makeProperty(company);
        const owner = makeOwner(company);
        await browser.post('/ownerships', { property_id: property.public_id, owner_id: owner.public_id, is_vendor: true, is_landlord: true });
        expect(activityTypes(property)).toEqual(expect.arrayContaining(['vendor_associated', 'landlord_associated']));
    });

    test('roles are changed and an ownership removed', async () => {
        const ownership = makeOwnership(makeProperty(company));
        await browser.patch(`/ownerships/${ownership.public_id}`, { is_vendor: false, is_landlord: true });
        expect(await browser.errors()).toEqual({});
        expect(fresh('ownerships', ownership)).toMatchObject({ is_vendor: 0, is_landlord: 1 });
        await browser.patch(`/ownerships/${ownership.public_id}`, { is_vendor: false, is_landlord: false });
        expect((await browser.errors()).roles).toBeDefined();
        await browser.delete(`/ownerships/${ownership.public_id}`);
        expect(count('ownerships')).toBe(0);
    });

    test('the owner page lists their properties and roles', async () => {
        const ownership = makeOwnership(makeProperty(company));
        const owner = db().get('SELECT * FROM owners WHERE id = ?', [ownership.owner_id])!;
        const { page } = await browser.visit(`/owners/${owner.public_id}`);
        expect(page.component).toBe('owners/Show');
        expect(page.props.ownerships).toHaveLength(1);
        expect(page.props.ownerships[0].roles).toEqual(['vendor']);
    });

    test('the owner search used by the property page', async () => {
        makeOwner(company, { last_name: 'Findable' });
        const res = await browser.getJson('/properties/owner-options?search=Findable');
        expect(res.body.data).toHaveLength(1);
    });
});

describe('activity', () => {
    test('the activity log is filtered by type', async () => {
        const property = makeProperty(company);
        makeOwnership(property);
        const { page } = await browser.visit('/activity?event_type=vendor_associated');
        expect(page.props.activities.data).toHaveLength(1);
        expect(page.props.activities.data[0].property.id).toBe(property.public_id);
    });
});
