import { defineConfig } from 'vitest/config';

export default defineConfig({
    test: {
        include: ['tests/**/*.test.ts'],
        setupFiles: ['tests/support/setup.ts'],
        environment: 'node',
        // Each test file gets its own in-memory database; files run in separate workers.
        pool: 'forks',
        // node:sqlite is behind a flag on Node 22.
        poolOptions: { forks: { execArgv: ['--experimental-sqlite', '--disable-warning=ExperimentalWarning'] } },
        testTimeout: 30_000,
        env: {
            NODE_ENV: 'test',
            APP_KEY: 'base64:dGVzdC1rZXktdGVzdC1rZXktdGVzdC1rZXktdGVzdA==',
            QUEUE_CONNECTION: 'sync',
            DB_DATABASE: ':memory:',
            CRM_SIMULATOR_RECORDS: '60',
            CRM_HTTP_TIMEOUT: '10',
        },
    },
});
