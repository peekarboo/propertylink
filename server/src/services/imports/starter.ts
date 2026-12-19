import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { config } from '../../config.js';
import { db, now, type Row } from '../../db/database.js';
import type { CrmProvider } from '../../domain/enums.js';
import { ulid } from '../../domain/ids.js';
import { ValidationError } from '../../http/validation.js';
import { dispatch } from '../jobs.js';
import { activeConnection } from '../records.js';

export interface UploadedFile {
    originalname: string;
    buffer: Buffer;
}

export function detectType(filename: string): 'csv' | 'json' {
    return path.extname(filename).toLowerCase() === '.json' ? 'json' : 'csv';
}

/** Create an import for an uploaded file, store the file and queue it for processing. */
export async function importFromFile(
    company: Row,
    user: Row | null,
    provider: CrmProvider,
    file: UploadedFile,
    type: 'csv' | 'json' | null,
): Promise<Row> {
    const sourceType = type ?? detectType(file.originalname);
    const active = activeConnection(company.id);
    const publicId = ulid();
    const storedPath = `imports/${company.public_id}/${publicId}.${sourceType}`;
    const id = db().insert('data_imports', {
        public_id: publicId,
        company_id: company.id,
        user_id: user?.id ?? null,
        crm_connection_id: active?.provider === provider ? active.id : null,
        provider,
        source_type: sourceType,
        original_filename: file.originalname.slice(0, 191),
        status: 'pending',
        created_at: now(),
        updated_at: now(),
    });
    try {
        const target = path.join(config.storage, storedPath);
        mkdirSync(path.dirname(target), { recursive: true });
        writeFileSync(target, file.buffer);
        db().update('data_imports', id, { stored_path: storedPath });
    } catch (error) {
        // Leave no pending import behind for a file that was never stored.
        db().run('DELETE FROM data_imports WHERE id = ?', [id]);
        throw error;
    }
    await dispatch('process-import', { importId: id });
    return db().get('SELECT * FROM data_imports WHERE id = ?', [id])!;
}

/** Create an import from the company's active CRM connection and queue it. */
export async function importFromApi(company: Row, user: Row | null): Promise<Row> {
    const connection = activeConnection(company.id);
    if (!connection) throw ValidationError.withMessages({ crm_connection: 'Activate a CRM connection before importing from its API.' });
    const id = db().insert('data_imports', {
        public_id: ulid(),
        company_id: company.id,
        user_id: user?.id ?? null,
        crm_connection_id: connection.id,
        provider: connection.provider,
        source_type: 'api',
        status: 'pending',
        created_at: now(),
        updated_at: now(),
    });
    await dispatch('process-import', { importId: id });
    return db().get('SELECT * FROM data_imports WHERE id = ?', [id])!;
}
