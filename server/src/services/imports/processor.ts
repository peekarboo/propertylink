import { existsSync } from 'node:fs';
import path from 'node:path';
import { config } from '../../config.js';
import { CrmApiError, MappingError, UnreadableFileError } from '../../crm/errors.js';
import { adapterFor } from '../../crm/registry.js';
import type { CrmAdapter, RawRecord } from '../../crm/types.js';
import { db, now, type Row } from '../../db/database.js';
import { connectionDetails } from '../connections.js';
import { validateRecord } from './validator.js';
import { RecordWriter } from './writer.js';

const ROW_BATCH = 200;
/** Raw payloads kept for rejected rows are trimmed to this many characters. */
const MAX_PAYLOAD = 8000;

type Counts = { total: number; created: number; updated: number; unchanged: number; rejected: number };

/**
 * Runs an import: reads the source through the provider adapter, validates each record,
 * writes it, and stores a per-record outcome and the overall totals.
 */
export async function processImport(importId: number): Promise<Row> {
    let imp = db().get('SELECT * FROM data_imports WHERE id = ?', [importId]);
    if (!imp) throw new Error(`Import ${importId} not found.`);
    db().update('data_imports', imp.id, { status: 'processing', started_at: now(), error_message: null, updated_at: now() });
    imp = db().get('SELECT * FROM data_imports WHERE id = ?', [importId])!;

    const adapter = adapterFor(imp.provider);
    const writer = new RecordWriter(imp);
    const counts: Counts = { total: 0, created: 0, updated: 0, unchanged: 0, rejected: 0 };
    let rows: Row[] = [];
    let status: string;
    let errorMessage: string | null = null;

    const flush = () => {
        for (const row of rows) db().insert('data_import_rows', row);
        rows = [];
    };

    try {
        for await (const [rowNumber, raw] of records(imp, adapter)) {
            counts.total++;
            const [outcome, propertyId, errors] = handle(raw, adapter, writer, imp);
            counts[outcome]++;
            // Unchanged records are counted but not listed individually.
            if (outcome !== 'unchanged') {
                rows.push({
                    data_import_id: imp.id,
                    row_number: rowNumber,
                    external_reference: adapter.referenceOf(raw)?.slice(0, 191) || null,
                    outcome,
                    property_id: propertyId,
                    errors: errors.length ? JSON.stringify(errors) : null,
                    payload: outcome === 'rejected' ? payload(raw) : null,
                    created_at: now(),
                    updated_at: now(),
                });
            }
            if (rows.length >= ROW_BATCH) {
                flush();
                saveCounts(imp, counts, writer.stats);
                // Let other requests run during long imports.
                await new Promise((resolve) => setImmediate(resolve));
            }
        }
        flush();
        status = counts.total === 0 ? 'failed' : counts.rejected > 0 ? 'completed_with_errors' : 'completed';
        if (counts.total === 0) errorMessage = 'The source contained no records.';
    } catch (error) {
        flush();
        status = 'failed';
        if (error instanceof UnreadableFileError || error instanceof CrmApiError) {
            errorMessage = error.message;
        } else {
            console.error(`Import ${imp.public_id} failed:`, error);
            errorMessage = 'The import stopped because of an unexpected error. Records processed before the error were kept.';
        }
    }

    saveCounts(imp, counts, writer.stats, { status, error_message: errorMessage, finished_at: now() });
    if (imp.source_type === 'api' && imp.crm_connection_id && status !== 'failed') {
        db().run('UPDATE crm_connections SET last_synced_at = ? WHERE id = ?', [now(), imp.crm_connection_id]);
    }
    return db().get('SELECT * FROM data_imports WHERE id = ?', [imp.id])!;
}

function handle(
    raw: RawRecord,
    adapter: CrmAdapter,
    writer: RecordWriter,
    imp: Row,
): ['created' | 'updated' | 'unchanged' | 'rejected', number | null, string[]] {
    let record;
    try {
        record = adapter.toPropertyRecord(raw);
    } catch (error) {
        if (error instanceof MappingError) return ['rejected', null, error.errors];
        throw error;
    }
    const errors = validateRecord(record, adapter);
    if (errors.length) return ['rejected', null, errors];
    try {
        const result = writer.write(record);
        return [result.outcome, result.property.id, []];
    } catch (error) {
        if (error instanceof Error && /constraint/i.test(error.message)) {
            console.warn(`Import ${imp.public_id}: record ${record.externalReference} could not be saved: ${error.message}`);
            return ['rejected', null, ['The record could not be saved because it conflicts with existing data.']];
        }
        throw error;
    }
}

async function* records(imp: Row, adapter: CrmAdapter): AsyncGenerator<[number, RawRecord]> {
    if (imp.source_type !== 'api') {
        const file = imp.stored_path ? path.join(config.storage, imp.stored_path) : null;
        if (!file || !existsSync(file)) throw new UnreadableFileError('The uploaded file is no longer available.');
        yield* adapter.readFile(file, imp.source_type);
        return;
    }
    const connection = db().get('SELECT * FROM crm_connections WHERE id = ? AND company_id = ?', [imp.crm_connection_id, imp.company_id]);
    if (!connection) throw new CrmApiError('The CRM connection for this import no longer exists.');
    const details = connectionDetails(connection);
    let cursor: string | null = null;
    let row = 0;
    let pages = 0;
    do {
        const page = await adapter.fetchPage(details, cursor);
        for (const record of page.records) {
            yield [++row, record && typeof record === 'object' && !Array.isArray(record) ? record : { _invalid: record }];
        }
        cursor = page.nextCursor;
    } while (cursor !== null && ++pages < config.crm.maxApiPages);
}

function payload(raw: RawRecord): string | null {
    let json: string;
    try {
        json = JSON.stringify(raw);
    } catch {
        return null;
    }
    return json.length > MAX_PAYLOAD ? JSON.stringify({ _truncated: json.slice(0, MAX_PAYLOAD) }) : json;
}

function saveCounts(imp: Row, counts: Counts, stats: Record<string, number>, extra: Record<string, string | null> = {}): void {
    db().update('data_imports', imp.id, {
        total_records: counts.total,
        created_count: counts.created,
        updated_count: counts.updated,
        unchanged_count: counts.unchanged,
        rejected_count: counts.rejected,
        summary: JSON.stringify(stats),
        updated_at: now(),
        ...extra,
    });
}
