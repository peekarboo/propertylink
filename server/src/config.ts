import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/** Repository root: two levels up from server/src (and from dist/server). */
export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

const envFile = process.env.PROPERTYLINK_ENV_FILE ?? path.join(ROOT, '.env');
if (existsSync(envFile) && process.env.NODE_ENV !== 'test') {
    // Values already in the environment win over the file.
    process.loadEnvFile(envFile);
}

function env(key: string, fallback = ''): string {
    const value = process.env[key];
    return value === undefined || value === '' ? fallback : value;
}

function bool(key: string, fallback: boolean): boolean {
    const value = process.env[key];
    if (value === undefined || value === '') return fallback;
    return ['1', 'true', 'yes', 'on'].includes(value.toLowerCase());
}

function int(key: string, fallback: number): number {
    const value = Number.parseInt(env(key), 10);
    return Number.isFinite(value) ? value : fallback;
}

function resolvePath(value: string): string {
    return value === ':memory:' || path.isAbsolute(value) ? value : path.join(ROOT, value);
}

const port = int('PORT', 8000);
const host = env('HOST', '127.0.0.1');
const appUrl = env('APP_URL', `http://${host === '0.0.0.0' ? '127.0.0.1' : host}:${port}`).replace(/\/$/, '');

export const config = {
    name: env('APP_NAME', 'PropertyLink'),
    env: env('NODE_ENV', 'development'),
    key: env('APP_KEY'),
    url: appUrl,
    host,
    port,
    debug: bool('APP_DEBUG', true),
    database: resolvePath(env('DB_DATABASE', 'storage/database.sqlite')),
    storage: resolvePath(env('STORAGE_PATH', 'storage/app')),
    publicDir: path.join(ROOT, 'public'),
    sampleDataDir: path.join(ROOT, 'database/sample-data'),
    /** "background" runs imports on an in-process worker; "sync" runs them inside the request (tests). */
    queue: env('QUEUE_CONNECTION', 'background') as 'background' | 'sync',
    sessionLifetimeMinutes: int('SESSION_LIFETIME', 120),
    uploadMaxKb: int('CRM_UPLOAD_MAX_KB', 10240),
    crm: {
        simulatorEnabled: bool('CRM_SIMULATOR_ENABLED', true),
        simulatorUrl: env('CRM_SIMULATOR_URL', `${appUrl}/simulated-crm`).replace(/\/$/, ''),
        recordsPerAccount: Math.max(1, int('CRM_SIMULATOR_RECORDS', 120)),
        httpTimeoutMs: int('CRM_HTTP_TIMEOUT', 20) * 1000,
        maxApiPages: int('CRM_MAX_API_PAGES', 200),
    },
    seed: {
        propertiesPerCompany: Math.max(10, int('SEED_PROPERTIES_PER_COMPANY', 1500)),
        demoPassword: env('SEED_DEMO_PASSWORD'),
    },
};

export type Config = typeof config;
