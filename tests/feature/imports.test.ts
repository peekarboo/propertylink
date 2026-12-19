import { readFileSync } from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, test } from 'vitest';
import { config } from '../../server/src/config.js';
import { db, type Row } from '../../server/src/db/database.js';
import { count, fresh, makeAdmin, makeCompany, makeConnection, makeUser } from '../support/factories.js';
import { Api, Browser, useLiveServer } from '../support/http.js';

useLiveServer();

const sample = (file: string) => readFileSync(path.join(config.sampleDataDir, file));
const manifest = JSON.parse(readFileSync(path.join(config.sampleDataDir, 'manifest.json'), 'utf8')).files as {
    file: string;
    records: number;
    invalid_records: number;
}[];
const latestImport = (): Row => db().get('SELECT * FROM data_imports ORDER BY id DESC LIMIT 1')!;

let company: Row, browser: Browser;

beforeEach(async () => {
    company = makeCompany();
    browser = await Browser.as(makeAdmin(company));
});

async function upload(provider: string, file: string, as?: string, who: Browser = browser): Promise<Row> {
    const res = await who.upload('/imports', { provider }, { name: as ?? path.basename(file), content: sample(file) });
    expect(res.status).toBe(303);
    const imp = latestImport();
    expect(res.headers.location).toBe(`/imports/${imp.public_id}`);
    return imp;
}

describe('file imports', () => {
    test.each([
        ['estateconnect', 'estateconnect/properties.json'],
        ['estateconnect', 'estateconnect/properties.csv'],
        ['propertyflow', 'propertyflow/listings.json'],
        ['propertyflow', 'propertyflow/listings.csv'],
        ['realtybase', 'realtybase/properties.json'],
        ['realtybase', 'realtybase/properties.csv'],
    ])('the %s sample %s imports', async (provider, file) => {
        const imp = await upload(provider, file);
        const expected = manifest.find((m) => m.file === file)!;
        expect(imp.status).toBe('completed_with_errors');
        expect(imp.total_records).toBe(expected.records);
        expect(imp.rejected_count).toBe(expected.invalid_records);
        expect(imp.created_count).toBe(expected.records - expected.invalid_records);
        expect(count('properties')).toBe(imp.created_count);
        expect(count('properties', 'source_provider = ?', [provider])).toBe(imp.created_count);
        expect(count('owners')).toBeGreaterThan(0);
        expect(count('data_import_rows', "data_import_id = ? AND outcome = 'rejected' AND payload IS NOT NULL", [imp.id])).toBe(imp.rejected_count);
    });

    test.each([
        ['estateconnect', 'properties'],
        ['propertyflow', 'listings'],
        ['realtybase', 'properties'],
    ])('JSON and CSV exports from %s produce the same records', async (provider, base) => {
        const json = await upload(provider, `${provider}/${base}.json`);
        const csv = await upload(provider, `${provider}/${base}.csv`);
        expect(csv.created_count).toBe(0);
        expect(csv.updated_count).toBe(0);
        expect(csv.unchanged_count).toBe(json.created_count);
    });

    test.each([
        ['estateconnect', 'properties'],
        ['propertyflow', 'listings'],
        ['realtybase', 'properties'],
    ])('re-importing %s data updates records by external reference and records activity', async (provider, base) => {
        await upload(provider, `${provider}/${base}.json`);
        const before = count('properties');
        const update = await upload(provider, `${provider}/${base}-update.json`);
        expect(count('properties')).toBe(before + update.created_count);
        expect(update.updated_count).toBe(25);
        expect(update.created_count).toBe(10);
        expect(update.rejected_count).toBe(0);
        const activity = db().all('SELECT * FROM property_activities WHERE data_import_id = ?', [update.id]);
        expect(activity.length).toBeGreaterThan(0);
        expect([...new Set(activity.map((a) => a.source))]).toEqual([provider]);
        expect(activity.some((a) => ['asking_price_changed', 'status_changed'].includes(a.event_type))).toBe(true);
    });

    test('rejected records explain why', async () => {
        const imp = await upload('estateconnect', 'estateconnect/properties.json');
        const errors = db()
            .all("SELECT errors FROM data_import_rows WHERE data_import_id = ? AND outcome = 'rejected'", [imp.id])
            .flatMap((r) => JSON.parse(r.errors))
            .join(' | ');
        expect(errors).toContain('postcode');
        expect(errors).toContain('LEGACY/0042');
        expect(errors).toContain('bedrooms');
        expect(errors).toContain('not-an-email');
    });

    test('the import page lists rejected rows first', async () => {
        const imp = await upload('estateconnect', 'estateconnect/properties.json');
        const { page } = await browser.visit(`/imports/${imp.public_id}`);
        expect(page.component).toBe('imports/Show');
        expect(page.props.import.is_finished).toBe(true);
        expect(page.props.rows.data[0].outcome).toBe('rejected');
        expect(page.props.rows.data[0].payload).toBeTypeOf('object');
        const rejected = (await browser.visit(`/imports/${imp.public_id}?outcome=rejected`)).page;
        expect(rejected.props.rows.total).toBe(imp.rejected_count);
    });

    test('the same external reference may exist for different companies', async () => {
        await upload('estateconnect', 'estateconnect/properties.json');
        const first = count('properties');
        const other = await Browser.as(makeUser(makeCompany()));
        const imp = await upload('estateconnect', 'estateconnect/properties.json', undefined, other);
        expect(imp.created_count).toBe(first);
        expect(count('properties')).toBe(first * 2);
    });

    test("a file in the wrong provider's format fails", async () => {
        const imp = await upload('estateconnect', 'realtybase/properties.csv');
        expect(imp.status).toBe('failed');
        expect(imp.error_message).toContain('missing the required columns');
    });

    test('invalid JSON fails the import with a message', async () => {
        await browser.upload('/imports', { provider: 'propertyflow' }, { name: 'broken.json', content: '{"data": [1, 2' });
        const imp = latestImport();
        expect(imp.status).toBe('failed');
        expect(imp.error_message).toBeTruthy();
    });

    test('uploads are validated', async () => {
        await browser.upload('/imports', { provider: 'nope' }, { name: 'photo.png', content: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 0, 0]) });
        const errors = await browser.errors();
        expect(Object.keys(errors).sort()).toEqual(['file', 'provider']);
        await browser.upload('/imports', { provider: 'estateconnect' }, null);
        expect((await browser.errors()).file).toBeDefined();
        expect(count('data_imports')).toBe(0);
    });

    test("overlap datasets describe the same addresses in each provider's format", async () => {
        for (const provider of ['estateconnect', 'propertyflow', 'realtybase']) await upload(provider, `overlap/${provider}.json`);
        const properties = count('properties');
        expect(properties).toBeGreaterThan(0);
        expect(count('addresses')).toBe(Math.floor(properties / 3));
    });

    test('sample files are downloadable and paths are checked', async () => {
        const res = await browser.get('/sample-data/estateconnect/properties.csv');
        expect(res.status).toBe(200);
        expect(res.headers['content-disposition']).toContain('properties.csv');
        expect((await browser.get('/sample-data/..%2F..%2F.env')).status).toBe(404);
        expect((await browser.get('/sample-data/estateconnect/nope.csv')).status).toBe(404);
    });

    test('files are imported over the API', async () => {
        const api = Api.as(makeUser(company));
        const res = await api.upload(
            '/api/v1/imports',
            { provider: 'realtybase' },
            { name: 'properties.json', content: sample('realtybase/properties.json') },
        );
        expect(res.status).toBe(202);
        const show = await api.get(`/api/v1/imports/${res.body.data.id}`);
        expect(show.body.data.status).toBe('completed_with_errors');
        const rows = await api.get(`/api/v1/imports/${res.body.data.id}/rows?outcome=rejected`);
        expect(rows.body.meta.total).toBe(show.body.data.rejected_count);
        expect((await api.get(`/api/v1/imports/${res.body.data.id}/rows?outcome=bogus`)).status).toBe(422);
    });
});

describe('API imports', () => {
    test.each([
        ['EstateConnect (page/pageSize)', 'estateconnect'],
        ['PropertyFlow (cursor)', 'propertyflow'],
        ['RealtyBase (OData $skip/$top)', 'realtybase'],
    ] as const)("the active connection is imported through the provider's paginated API: %s", async (_name, provider) => {
        const connection = makeConnection(company, provider, { active: true });
        expect((await browser.post('/imports/api', {}, '/imports/create')).status).toBe(303);
        const imp = latestImport();
        expect(imp).toMatchObject({ status: 'completed', provider, crm_connection_id: connection.id, total_records: 60, created_count: 60 });
        expect(count('properties', 'crm_connection_id = ?', [connection.id])).toBe(60);
        expect(fresh('crm_connections', connection).last_synced_at).not.toBeNull();

        // A second run finds every record unchanged.
        await browser.post('/imports/api', {}, '/imports/create');
        expect(latestImport().unchanged_count).toBe(60);
        expect(count('properties')).toBe(60);
    });

    test('an API import needs an active connection', async () => {
        makeConnection(company);
        await browser.post('/imports/api', {}, '/imports/create');
        const flash = await browser.flashed();
        expect(flash.errors.crm_connection).toBeDefined();
        expect(flash.error).toBeTruthy();
        expect(count('data_imports')).toBe(0);
    });

    test("an authentication failure fails the import with the provider's message", async () => {
        makeConnection(company, 'estateconnect', { active: true, credentials: { api_key: 'bogus' } });
        await browser.post('/imports/api', {}, '/imports/create');
        const imp = latestImport();
        expect(imp.status).toBe('failed');
        expect(imp.error_message).toContain('401');
    });

    test('imports run on the background worker outside tests', async () => {
        const { dispatch, work } = await import('../../server/src/services/jobs.js');
        config.queue = 'background';
        try {
            makeConnection(company, 'estateconnect', { active: true });
            const id = db().insert('data_imports', {
                public_id: '01JTESTIMPORT0000000000000',
                company_id: company.id,
                crm_connection_id: db().get('SELECT id FROM crm_connections')!.id,
                provider: 'estateconnect',
                source_type: 'api',
                status: 'pending',
            });
            await dispatch('process-import', { importId: id });
            expect(count('jobs')).toBe(1);
            await work();
            expect(count('jobs')).toBe(0);
            expect(db().get('SELECT status FROM data_imports WHERE id = ?', [id])!.status).toBe('completed');
        } finally {
            config.queue = 'sync';
        }
    });
});
