import { adapterFor } from '../crm/registry.js';
import type { ConnectionDetails, ConnectionTestResult } from '../crm/types.js';
import { db, now, type Row } from '../db/database.js';
import { connectionCredentials } from './records.js';

export function connectionDetails(connection: Row): ConnectionDetails {
    return { base_url: connection.base_url, credentials: connectionCredentials(connection) };
}

/** Call the provider API with the connection's credentials and record the outcome. */
export async function testConnection(connection: Row): Promise<ConnectionTestResult> {
    const result = await adapterFor(connection.provider).testConnection(connectionDetails(connection));
    db().update('crm_connections', connection.id, {
        last_test_status: result.successful ? 'success' : 'failed',
        last_test_message: result.message.slice(0, 191),
        last_tested_at: now(),
        updated_at: now(),
    });
    return result;
}
