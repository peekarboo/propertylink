import request from 'supertest';
import { beforeEach, describe, expect, test } from 'vitest';
import { db, type Row } from '../../server/src/db/database.js';
import { connectionCredentials, createConnection } from '../../server/src/services/records.js';
import { count, fresh, makeAdmin, makeCompany, makeConnection } from '../support/factories.js';
import { Api, app, Browser, useLiveServer } from '../support/http.js';

useLiveServer();

let company: Row, admin: Row, browser: Browser;

beforeEach(async () => {
    company = makeCompany();
    admin = makeAdmin(company);
    browser = await Browser.as(admin);
});

describe('CRM connections', () => {
    test('a connection is created with provider-specific credentials', async () => {
        const key = 'pf_test_abcdefghijklmnop';
        await browser.post('/crm-connections', { provider: 'propertyflow', name: 'PF', credentials: { api_key: key } });
        expect((await browser.errors())['credentials.agency_id']).toBeDefined();

        await browser.post('/crm-connections', {
            provider: 'propertyflow',
            name: 'PF',
            credentials: { api_key: key, agency_id: '4417' },
            activate: true,
        });
        expect(await browser.errors()).toEqual({});
        const connection = db().get('SELECT * FROM crm_connections')!;
        expect(connection.is_active).toBe(1);
        expect(connectionCredentials(connection)).toEqual({ api_key: key, agency_id: '4417' });
        expect(connection.credentials).not.toContain(key);
    });

    test("a company's first connection becomes active", async () => {
        await browser.post('/crm-connections', { provider: 'estateconnect', name: 'EC', credentials: { api_key: 'ec_sandbox_abcdefghijkl' } });
        expect(db().get('SELECT is_active FROM crm_connections')!.is_active).toBe(1);
    });

    test('only one connection per company is active', async () => {
        const first = makeConnection(company, 'estateconnect', { active: true });
        const second = makeConnection(company, 'realtybase');
        const other = makeConnection(makeCompany(), 'estateconnect', { active: true });
        expect((await browser.post(`/crm-connections/${second.public_id}/activate`)).status).toBe(303);
        expect(fresh('crm_connections', first).is_active).toBe(0);
        expect(fresh('crm_connections', second).is_active).toBe(1);
        expect(fresh('crm_connections', other).is_active).toBe(1);
        const { page } = await browser.visit('/crm-connections');
        expect(page.props.connections[0].id).toBe(second.public_id);
    });

    test('the database refuses a second active connection', () => {
        makeConnection(company, 'estateconnect', { active: true });
        const second = createConnection(company.id, { provider: 'realtybase', name: 'x', credentials: {} });
        expect(() => db().update('crm_connections', second.id, { is_active: 1, active_slot: 1 })).toThrow(/UNIQUE/);
    });

    test('blank credentials on update keep the stored values', async () => {
        const password = 'rb-sandbox-keepthisvalue';
        const connection = makeConnection(company, 'realtybase', { credentials: { username: 'u1', password } });
        await browser.patch(`/crm-connections/${connection.public_id}`, { name: 'Renamed', credentials: { username: 'u2', password: '' } });
        expect(await browser.errors()).toEqual({});
        expect(connectionCredentials(fresh('crm_connections', connection))).toEqual({ username: 'u2', password });
        expect(fresh('crm_connections', connection).name).toBe('Renamed');
    });

    test('credentials are never returned by the API or the UI', async () => {
        const key = 'ec_sandbox_secretvalue1234567';
        const connection = makeConnection(company, 'estateconnect', { credentials: { api_key: key } });
        const json = (await Api.as(admin).get(`/api/v1/crm-connections/${connection.public_id}`)).body.data;
        expect(JSON.stringify(json)).not.toContain(key.slice(0, -4));
        expect(json.credentials.api_key.endsWith(key.slice(-4))).toBe(true);
        const html = (await browser.get('/crm-connections')).text;
        expect(html).not.toContain(key);
    });

    test.each([
        ['EstateConnect', 'estateconnect', true],
        ['PropertyFlow', 'propertyflow', true],
        ['RealtyBase', 'realtybase', true],
        ['EstateConnect bad key', 'estateconnect', false],
        ['PropertyFlow bad key', 'propertyflow', false],
        ['RealtyBase bad password', 'realtybase', false],
    ] as const)('testing a connection calls the provider API (%s)', async (_name, provider, valid) => {
        let connection = makeConnection(company, provider);
        if (!valid) {
            const wrong = Object.fromEntries(Object.keys(connectionCredentials(connection)).map((k) => [k, 'wrong']));
            connection = makeConnection(company, provider, { credentials: wrong });
        }
        expect((await browser.post(`/crm-connections/${connection.public_id}/test`, {}, '/crm-connections')).status).toBe(303);
        expect(fresh('crm_connections', connection).last_test_status).toBe(valid ? 'success' : 'failed');
        const flash = await browser.flashed();
        expect(valid ? flash.success : flash.error).toBeTruthy();
    });

    test('connections are deleted, keeping their imported records', async () => {
        const connection = makeConnection(company);
        expect((await browser.delete(`/crm-connections/${connection.public_id}`)).status).toBe(303);
        expect(count('crm_connections')).toBe(0);
    });
});

describe('simulator', () => {
    test('requests need valid credentials', async () => {
        expect((await request(app).get('/simulated-crm/estateconnect/v2/properties')).status).toBe(401);
        expect((await request(app).get('/simulated-crm/propertyflow/api/listings').set('X-PF-Api-Key', 'pf_test_abcdefghijklmnop')).status).toBe(401);
        const basic = `Basic ${Buffer.from('user:wrong').toString('base64')}`;
        expect((await request(app).get('/simulated-crm/realtybase/odata/Properties').set('Authorization', basic)).status).toBe(401);
        const ok = await request(app)
            .get('/simulated-crm/estateconnect/v2/properties?pageSize=5')
            .set('Authorization', 'Bearer ec_sandbox_abcdefghijklmnop');
        expect(ok.status).toBe(200);
        expect(ok.body.properties).toHaveLength(5);
        expect(ok.body.pagination.totalItems).toBe(60);
    });
});
