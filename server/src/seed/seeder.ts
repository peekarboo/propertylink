import { randomInt } from 'node:crypto';
import { copyFileSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { config, ROOT } from '../config.js';
import { formatterFor } from '../crm/registry.js';
import { fictionalPhone, PortfolioGenerator } from '../crm/synthetic/portfolio.js';
import { sampleCatalogue, samplePath } from '../crm/synthetic/samples.js';
import { db, now, type Row } from '../db/database.js';
import { hashPassword } from '../domain/crypto.js';
import { CRM_PROVIDERS, type CrmProvider, type UserRole } from '../domain/enums.js';
import { ulid } from '../domain/ids.js';
import { processImport } from '../services/imports/processor.js';
import { activateConnection, createConnection } from '../services/records.js';
import { PortfolioWriter } from './portfolio-writer.js';

/**
 * Seeds an entirely synthetic demo environment.
 *
 * No credentials are stored in the repository: the demo account password comes from
 * SEED_DEMO_PASSWORD or is generated, and the sandbox CRM credentials are generated on
 * every run. Both are printed and written to storage/app/private/demo-credentials.txt.
 */

interface CompanyDefinition {
    name: string;
    slug: string;
    contact_name: string;
    email: string;
    phone: string;
    town: string;
    postcode: string;
    provider: CrmProvider;
    users: { name: string; email: string; role: UserRole }[];
    seed: number;
}

const COMPANIES: CompanyDefinition[] = [
    {
        name: 'Northfield Estates',
        slug: 'northfield-estates',
        contact_name: 'Operations Team',
        email: 'hello@northfield.example.com',
        phone: fictionalPhone(101),
        town: 'Leeds',
        postcode: 'LS1 4AB',
        provider: 'estateconnect',
        users: [
            { name: 'Nadia Manager', email: 'manager@northfield.test', role: 'admin' },
            { name: 'Noah Negotiator', email: 'agent@northfield.test', role: 'member' },
        ],
        seed: 101,
    },
    {
        name: 'Harbour & Vale Lettings',
        slug: 'harbour-vale-lettings',
        contact_name: 'Lettings Desk',
        email: 'lettings@harbourvale.example.org',
        phone: fictionalPhone(202),
        town: 'Bristol',
        postcode: 'BS1 5TR',
        provider: 'propertyflow',
        users: [{ name: 'Hannah Manager', email: 'manager@harbourvale.test', role: 'admin' }],
        seed: 202,
    },
    {
        name: 'Kingsgate Property Group',
        slug: 'kingsgate-property-group',
        contact_name: 'Head Office',
        email: 'info@kingsgate.example.net',
        phone: fictionalPhone(303),
        town: 'York',
        postcode: 'YO1 7HH',
        provider: 'realtybase',
        users: [{ name: 'Kai Manager', email: 'manager@kingsgate.test', role: 'admin' }],
        seed: 303,
    },
];

export const CREDENTIALS_FILE = path.join('private', 'demo-credentials.txt');

const ALPHANUMERIC = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
const random = (length: number) => Array.from({ length }, () => ALPHANUMERIC[randomInt(ALPHANUMERIC.length)]).join('');

export interface SeedOptions {
    propertiesPerCompany?: number;
    password?: string;
    log?: (message: string) => void;
}

export async function seed(options: SeedOptions = {}) {
    const log = options.log ?? console.log;
    const perCompany = Math.max(10, options.propertiesPerCompany ?? config.seed.propertiesPerCompany);
    const password = options.password || config.seed.demoPassword || random(16);
    const hashed = hashPassword(password);
    const summary: string[] = [];

    /** Fresh credentials in the format each simulated CRM accepts. They only work against the built-in simulators. */
    const sandboxCredentials = (provider: CrmProvider, account: string): Record<string, string> => {
        const credentials: Record<string, string> =
            provider === 'estateconnect'
                ? { api_key: `ec_sandbox_${random(24)}` }
                : provider === 'propertyflow'
                  ? { agency_id: String(randomInt(1000, 10000)), api_key: `pf_test_${random(24)}` }
                  : { username: `${account.replace(/-/g, '.')}.integration`, password: `rb-sandbox-${random(24)}` };
        summary.push(
            `${account} (${CRM_PROVIDERS[provider]}): ${Object.entries(credentials)
                .map(([k, v]) => `${k}=${v}`)
                .join(', ')}`,
        );
        return credentials;
    };

    const createUser = (values: { name: string; email: string; role: UserRole; company_id?: number | null; is_platform_admin?: number }): Row => {
        const id = db().insert('users', {
            company_id: null,
            is_platform_admin: 0,
            ...values,
            password: hashed,
            created_at: now(),
            updated_at: now(),
        });
        return db().get('SELECT * FROM users WHERE id = ?', [id])!;
    };
    const createCompany = (values: Record<string, string>): Row => {
        const id = db().insert('companies', { public_id: ulid(), ...values, is_active: 1, created_at: now(), updated_at: now() });
        return db().get('SELECT * FROM companies WHERE id = ?', [id])!;
    };

    const admin = createUser({ name: 'Platform Admin', email: 'admin@propertylink.test', role: 'admin', is_platform_admin: 1 });

    for (const definition of COMPANIES) {
        const { provider, users, seed: seedValue, ...details } = definition;
        const company = createCompany(details);
        for (const u of users) createUser({ ...u, company_id: company.id });

        let connection = createConnection(company.id, {
            provider,
            name: `${CRM_PROVIDERS[provider]} (sandbox)`,
            credentials: sandboxCredentials(provider, definition.slug),
        });
        connection = activateConnection(connection);

        const formatter = formatterFor(provider);
        const records = new PortfolioGenerator(seedValue).generate(perCompany, formatter);
        const stats = new PortfolioWriter(company, connection, formatter, seedValue).write(records);
        log(
            `${company.name}: ${stats.properties} properties, ${stats.addresses} addresses, ${stats.owners} owners, ${stats.ownerships} ownerships, ${stats.activities} activities`,
        );

        await runSampleImport(company, connection, admin, log);
    }

    // A previous, now inactive connection: a company keeps only one active connection.
    const northfield = db().get("SELECT id FROM companies WHERE slug = 'northfield-estates'")!;
    createConnection(northfield.id, {
        provider: 'realtybase',
        name: 'RealtyBase (previous CRM)',
        credentials: sandboxCredentials('realtybase', 'northfield-legacy'),
    });

    // A company with no data or connection yet, to show empty states.
    const empty = createCompany({ name: 'Ashdown Homes', slug: 'ashdown-homes', town: 'Canterbury', email: 'hello@ashdown.example.com' });
    createUser({ name: 'Ash Manager', email: 'manager@ashdown.test', company_id: empty.id, role: 'admin' });

    const file = path.join(config.storage, CREDENTIALS_FILE);
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(
        file,
        [
            'PropertyLink demo credentials (generated by the seeder; local use only)',
            '',
            `Password for every demo account: ${password}`,
            '',
            'Demo accounts: admin@propertylink.test (platform admin), manager@northfield.test, agent@northfield.test,',
            '               manager@harbourvale.test, manager@kingsgate.test, manager@ashdown.test',
            '',
            'Sandbox CRM credentials:',
            ...summary.map((line) => `  ${line}`),
            '',
        ].join('\n'),
        { mode: 0o600 },
    );
    log('');
    log(`Demo account password: ${password}`);
    log(`Demo credentials saved to ${path.relative(ROOT, file)}`);
    return { password, credentialsFile: file };
}

/** Import the provider's sample CSV so the imports screens have real results to show. */
async function runSampleImport(company: Row, connection: Row, user: Row, log: (message: string) => void) {
    const entry = sampleCatalogue().find((e) => e.provider === connection.provider && e.format === 'csv');
    const source = entry ? samplePath(entry.file) : null;
    if (!entry || !source) return;
    const stored = `imports/${company.public_id}/seed-${path.basename(entry.file)}`;
    mkdirSync(path.dirname(path.join(config.storage, stored)), { recursive: true });
    copyFileSync(source, path.join(config.storage, stored));
    const id = db().insert('data_imports', {
        public_id: ulid(),
        company_id: company.id,
        crm_connection_id: connection.id,
        user_id: user.id,
        provider: connection.provider,
        source_type: 'csv',
        original_filename: path.basename(entry.file),
        stored_path: stored,
        status: 'pending',
        created_at: now(),
        updated_at: now(),
    });
    const imp = await processImport(id);
    log(`  sample import ${path.basename(entry.file)}: ${imp.created_count} created, ${imp.updated_count} updated, ${imp.rejected_count} rejected`);
}
