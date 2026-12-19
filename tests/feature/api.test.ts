import { beforeEach, describe, expect, test } from 'vitest';
import { db, type Row } from '../../server/src/db/database.js';
import { count, makeCompany, makeOwner, makeOwnership, makeProperty, makeUser } from '../support/factories.js';
import { Api } from '../support/http.js';

let company: Row, api: Api;

beforeEach(() => {
    company = makeCompany();
    api = Api.as(makeUser(company));
});

describe('properties API', () => {
    test('properties are listed with pagination, filters and sorting', async () => {
        for (let i = 0; i < 3; i++) makeProperty(company, { bedrooms: 2 });
        const big = makeProperty(company, { bedrooms: 5, asking_price: 950000 });

        const page = await api.get('/api/v1/properties?per_page=2');
        expect(page.status).toBe(200);
        expect(page.body.data).toHaveLength(2);
        expect(page.body.meta.total).toBe(4);
        expect(page.body.data[0]).toHaveProperty('address.postcode');
        expect(page.body.links.next).toContain('page=2');

        expect((await api.get('/api/v1/properties?min_bedrooms=4')).body.data.map((p: Row) => p.id)).toEqual([big.public_id]);
        expect((await api.get('/api/v1/properties?sort=asking_price&direction=desc')).body.data[0].id).toBe(big.public_id);
    });

    test('a property is created, read and updated', async () => {
        const created = await api.post('/api/v1/properties', {
            address: {
                flat_number: 'Flat 2',
                building_name: 'Mill House',
                street: 'Canal Street',
                town: 'Leeds',
                postcode: 'LS1 4AB',
                uprn: '900000000001',
            },
            property_type: 'flat',
            bedrooms: 1,
            status: 'to_let',
            rental_price: 950,
            rent_frequency: 'pcm',
            source_provider: 'estateconnect',
            external_reference: 'EC-PRP-123456',
        });
        expect(created.status).toBe(201);
        const id = created.body.data.id;

        const show = await api.get(`/api/v1/properties/${id}`);
        expect(show.body.data.external_reference).toBe('EC-PRP-123456');
        expect(show.body.data.address.uprn).toBe('900000000001');

        const updated = await api.patch(`/api/v1/properties/${id}`, { status: 'let' });
        expect(updated.status).toBe(200);
        expect(updated.body.data.status).toBe('let');

        const activities = await api.get(`/api/v1/properties/${id}/activities`);
        expect(activities.body.data.map((a: Row) => a.event_type)).toContain('property_let');
    });

    test('validation errors are returned as JSON', async () => {
        const property = await api.post('/api/v1/properties', { status: 'bogus', bedrooms: -1 });
        expect(property.status).toBe(422);
        expect(Object.keys(property.body.errors)).toEqual(expect.arrayContaining(['status', 'bedrooms', 'address']));

        const owner = await api.post('/api/v1/owners', { owner_type: 'individual', email: 'nope' });
        expect(Object.keys(owner.body.errors)).toEqual(expect.arrayContaining(['last_name', 'email']));

        const ownership = await api.post('/api/v1/ownerships', { property_id: 'missing', owner_id: 'missing' });
        expect(Object.keys(ownership.body.errors)).toEqual(expect.arrayContaining(['property_id', 'owner_id']));

        const missing = await api.get('/api/v1/properties/does-not-exist');
        expect(missing.status).toBe(404);
        expect(missing.body).toHaveProperty('message');
    });

    test('malformed JSON is a 400', async () => {
        const res = await api.post('/api/v1/properties').set('Content-Type', 'application/json').send('{"status": ');
        expect(res.status).toBe(400);
    });

    test('external references are unique per company and provider', async () => {
        const payload = (provider: string) => ({
            address: { building_number: '1', street: 'High Street', town: 'Bath', postcode: 'BA1 1AA' },
            status: 'for_sale',
            source_provider: provider,
            external_reference: 'REF-1',
        });
        expect((await api.post('/api/v1/properties', payload('estateconnect'))).status).toBe(201);
        const clash = await api.post('/api/v1/properties', payload('estateconnect'));
        expect(clash.status).toBe(422);
        expect(clash.body.errors.external_reference).toBeDefined();
        expect((await api.post('/api/v1/properties', payload('propertyflow'))).status).toBe(201);
        expect((await Api.as(makeUser()).post('/api/v1/properties', payload('estateconnect'))).status).toBe(201);
        expect(count('properties', "external_reference = 'REF-1'")).toBe(3);
    });

    test('the database enforces external reference uniqueness', () => {
        makeProperty(company, { source_provider: 'estateconnect', external_reference: 'EC-PRP-000001' });
        expect(() => makeProperty(company, { source_provider: 'estateconnect', external_reference: 'EC-PRP-000001' })).toThrow(/UNIQUE/);
    });
});

describe('owners and ownerships API', () => {
    test('owners, vendors and landlords are listed with their properties', async () => {
        const property = makeProperty(company);
        const vendor = makeOwner(company);
        const both = makeOwner(company);
        makeOwnership(property, vendor);
        makeOwnership(property, both, { is_landlord: 1 });

        expect((await api.get('/api/v1/vendors')).body.data).toHaveLength(2);
        const landlords = await api.get('/api/v1/landlords');
        expect(landlords.body.data.map((o: Row) => o.id)).toEqual([both.public_id]);
        expect(landlords.body.data[0]).toMatchObject({ vendor_count: 1, landlord_count: 1 });

        const properties = await api.get(`/api/v1/owners/${both.public_id}/properties`);
        expect(properties.body.data[0].roles).toEqual(['vendor', 'landlord']);
        expect(properties.body.data[0].property.id).toBe(property.public_id);
        expect((await api.get(`/api/v1/properties/${property.public_id}/owners`)).body.data).toHaveLength(2);
    });

    test('ownerships are managed through the API', async () => {
        const property = makeProperty(company);
        const owner = makeOwner(company);
        const created = await api.post('/api/v1/ownerships', { property_id: property.public_id, owner_id: owner.public_id, is_landlord: true });
        expect(created.status).toBe(201);
        expect(created.body.data.roles).toEqual(['landlord']);
        const id = created.body.data.id;

        const updated = await api.patch(`/api/v1/ownerships/${id}`, { is_vendor: true });
        expect(updated.body.data.roles).toEqual(['vendor', 'landlord']);
        expect((await api.patch(`/api/v1/ownerships/${id}`, { property_id: 'x' })).status).toBe(422);
        expect((await api.get(`/api/v1/ownerships?property=${property.public_id}`)).body.data).toHaveLength(1);
        expect((await api.delete(`/api/v1/ownerships/${id}`)).status).toBe(204);
    });
});

describe('other endpoints', () => {
    test('activity is recorded and listed', async () => {
        const property = makeProperty(company);
        const created = await api.post(`/api/v1/properties/${property.public_id}/activities`, {
            event_type: 'property_withdrawn',
            description: 'Vendor changed their mind',
            metadata: { reason: 'personal' },
        });
        expect(created.status).toBe(201);
        expect(created.body.data).toMatchObject({ event_type: 'property_withdrawn', source: 'manual', metadata: { reason: 'personal' } });
        expect((await api.post(`/api/v1/properties/${property.public_id}/activities`, { event_type: 'made_up' })).status).toBe(422);
        expect((await api.get('/api/v1/activities?event_type=property_withdrawn')).body.data).toHaveLength(1);
    });

    test('addresses, dashboard and providers respond', async () => {
        makeProperty(company);
        makeProperty(company);
        expect((await api.get('/api/v1/addresses')).body.data).toHaveLength(2);
        expect((await api.get('/api/v1/dashboard')).body.data.totals.properties).toBe(2);
        expect((await api.get('/api/v1/crm-providers')).body.data).toHaveLength(3);
        const address = db().get('SELECT public_id FROM addresses LIMIT 1')!;
        const show = await api.get(`/api/v1/addresses/${address.public_id}`);
        expect(show.body.data.properties_count).toBe(1);
        expect(show.body.data.properties).toHaveLength(1);
    });

    test('unknown API routes return JSON 404s', async () => {
        const res = await api.get('/api/v1/nothing-here');
        expect(res.status).toBe(404);
        expect(res.body.message).toBe('Not found.');
    });

    test('the per_page size is capped', async () => {
        makeProperty(company);
        expect((await api.get('/api/v1/properties?per_page=5000')).body.meta.per_page).toBe(25);
    });
});
