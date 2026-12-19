import { beforeEach, describe, expect, test } from 'vitest';
import { db, now, type Row } from '../../server/src/db/database.js';
import { ulid } from '../../server/src/domain/ids.js';
import {
    count,
    fresh,
    makeAdmin,
    makeCompany,
    makeConnection,
    makeOwner,
    makeOwnership,
    makePlatformAdmin,
    makeProperty,
} from '../support/factories.js';
import { Api, Browser } from '../support/http.js';

let mine: Row, theirs: Row, user: Row, myProperty: Row, theirProperty: Row, theirOwner: Row, theirOwnership: Row, theirConnection: Row;

beforeEach(() => {
    mine = makeCompany({ name: 'Mine' });
    theirs = makeCompany({ name: 'Theirs' });
    user = makeAdmin(mine);
    myProperty = makeProperty(mine);
    theirProperty = makeProperty(theirs);
    theirOwner = makeOwner(theirs);
    theirOwnership = makeOwnership(theirProperty);
    theirConnection = makeConnection(theirs, 'estateconnect', { active: true });
});

describe('web', () => {
    test("index pages only list the current company's records", async () => {
        const { page } = await (await Browser.as(user)).visit('/properties');
        expect(page.component).toBe('properties/Index');
        expect(page.props.properties.data).toHaveLength(1);
        expect(page.props.properties.data[0].id).toBe(myProperty.public_id);
    });

    test.each([
        ['property', () => `/properties/${theirProperty.public_id}`],
        ['property edit', () => `/properties/${theirProperty.public_id}/edit`],
        ['address', () => `/addresses/${db().get('SELECT public_id FROM addresses WHERE id = ?', [theirProperty.address_id])!.public_id}`],
        ['owner', () => `/owners/${theirOwner.public_id}`],
        ['connection edit', () => `/crm-connections/${theirConnection.public_id}/edit`],
    ])("another company's %s is not found", async (_name, url) => {
        expect((await (await Browser.as(user)).visit(url())).status).toBe(404);
    });

    test("another company's records cannot be changed", async () => {
        const browser = await Browser.as(user);
        expect((await browser.patch(`/properties/${theirProperty.public_id}`, { status: 'withdrawn' })).status).toBe(404);
        expect((await browser.delete(`/ownerships/${theirOwnership.public_id}`)).status).toBe(404);
        expect((await browser.post(`/crm-connections/${theirConnection.public_id}/activate`)).status).toBe(404);
        expect(fresh('properties', theirProperty).status).toBe('for_sale');
        expect(count('ownerships', 'id = ?', [theirOwnership.id])).toBe(1);
    });

    test('records from another company cannot be linked', async () => {
        const browser = await Browser.as(user);
        await browser.post('/ownerships', { property_id: myProperty.public_id, owner_id: theirOwner.public_id, is_vendor: true });
        expect((await browser.errors()).owner_id).toBeDefined();
    });

    test('a platform admin switches company', async () => {
        const browser = await Browser.as(makePlatformAdmin());
        expect((await browser.post(`/companies/${theirs.public_id}/switch`)).status).toBe(303);
        const { page } = await browser.visit('/properties');
        expect(page.props.properties.data[0].id).toBe(theirProperty.public_id);
        expect(page.props.currentCompany.id).toBe(theirs.public_id);
    });

    test('company users cannot switch company', async () => {
        expect((await (await Browser.as(user)).post(`/companies/${theirs.public_id}/switch`)).status).toBe(403);
    });

    test('users of an inactive company are refused', async () => {
        const browser = await Browser.as(user);
        db().update('companies', mine.id, { is_active: 0 });
        expect((await browser.visit('/dashboard')).status).toBe(403);
    });

    test('imports are scoped to the company', async () => {
        const id = db().insert('data_imports', {
            public_id: ulid(),
            company_id: theirs.id,
            provider: 'estateconnect',
            source_type: 'json',
            status: 'completed',
            created_at: now(),
            updated_at: now(),
        });
        const theirImport = db().get('SELECT * FROM data_imports WHERE id = ?', [id])!;
        expect((await (await Browser.as(user)).visit(`/imports/${theirImport.public_id}`)).status).toBe(404);
    });

    test('company users only see their own company', async () => {
        const { page } = await (await Browser.as(user)).visit('/companies');
        expect(page.props.companies.data.map((c: { id: string }) => c.id)).toEqual([mine.public_id]);
        expect((await (await Browser.as(user)).visit(`/companies/${theirs.public_id}`)).status).toBe(403);
    });
});

describe('API', () => {
    test("only the token holder's company is exposed", async () => {
        const api = Api.as(user);
        const list = await api.get('/api/v1/properties');
        expect(list.status).toBe(200);
        expect(list.body.data).toHaveLength(1);
        expect(list.body.data[0].id).toBe(myProperty.public_id);
        expect((await api.get(`/api/v1/properties/${theirProperty.public_id}`)).status).toBe(404);
        expect((await api.get(`/api/v1/owners/${theirOwner.public_id}`)).status).toBe(404);
        expect((await api.patch(`/api/v1/properties/${theirProperty.public_id}`, { bedrooms: 9 })).status).toBe(404);
        expect((await api.delete(`/api/v1/ownerships/${theirOwnership.public_id}`)).status).toBe(404);
        expect((await api.get(`/api/v1/companies/${theirs.public_id}`)).status).toBe(403);
    });

    test('a company user cannot choose another company with the header', async () => {
        const res = await Api.as(user).get('/api/v1/properties', { 'X-Company-Id': theirs.public_id });
        expect(res.status).toBe(200);
        expect(res.body.data[0].id).toBe(myProperty.public_id);
    });

    test('a platform admin chooses the company with the X-Company-Id header', async () => {
        const api = Api.as(makePlatformAdmin());
        const res = await api.get('/api/v1/properties', { 'X-Company-Id': theirs.public_id });
        expect(res.body.data).toHaveLength(1);
        expect(res.body.data[0].id).toBe(theirProperty.public_id);
        expect((await api.get('/api/v1/properties', { 'X-Company-Id': 'nope' })).status).toBe(404);
        const none = await api.get('/api/v1/properties');
        expect(none.status).toBe(422);
        expect(none.body.message).toContain('X-Company-Id');
    });
});
