import { randomBytes } from 'node:crypto';
import { defineConfig } from 'vitest/config';

export default defineConfig({
    test: {
        include: ['tests/**/*.test.ts'],
        globalSetup: ['tests/support/samples.ts'],
        setupFiles: ['tests/support/setup.ts'],
        environment: 'node',
        // Each test file gets its own in-memory database; files run in separate workers.
        pool: 'forks',
        // node:sqlite is behind a flag on Node 22.
        poolOptions: { forks: { execArgv: ['--experimental-sqlite', '--disable-warning=ExperimentalWarning'] } },
        testTimeout: 30_000,
        env: {
            NODE_ENV: 'test',
            // A throwaway encryption key for each run; no key is stored in the repository.
            APP_KEY: `base64:${randomBytes(32).toString('base64')}`,
            QUEUE_CONNECTION: 'sync',
            DB_DATABASE: ':memory:',
            CRM_SIMULATOR_RECORDS: '60',
            CRM_HTTP_TIMEOUT: '10',
        },
    },
});
