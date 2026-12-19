import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeEach } from 'vitest';
import { config } from '../../server/src/config.js';
import { clearSimulatorCache } from '../../server/src/crm/simulator.js';
import { Database, useDatabase } from '../../server/src/db/database.js';
import { resetRateLimits } from '../../server/src/http/core.js';

// Uploaded files go to a temporary directory per test file.
const storage = mkdtempSync(path.join(tmpdir(), 'propertylink-test-'));
config.storage = storage;

beforeEach(() => {
    const database = new Database(':memory:');
    database.migrate();
    useDatabase(database);
    resetRateLimits();
    clearSimulatorCache();
});

afterAll(() => {
    useDatabase(null);
    rmSync(storage, { recursive: true, force: true });
});
