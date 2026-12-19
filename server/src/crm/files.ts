import { readFileSync, writeFileSync } from 'node:fs';
import { UnreadableFileError } from './errors.js';

/** Parse RFC 4180 CSV text into rows of fields (quoted fields may contain commas, quotes and newlines). */
export function parseCsv(text: string): string[][] {
    const rows: string[][] = [];
    let row: string[] = [];
    let field = '';
    let quoted = false;
    for (let i = 0; i < text.length; i++) {
        const char = text[i];
        if (quoted) {
            if (char === '"') {
                if (text[i + 1] === '"') {
                    field += '"';
                    i++;
                } else {
                    quoted = false;
                }
            } else {
                field += char;
            }
        } else if (char === '"' && field === '') {
            quoted = true;
        } else if (char === ',') {
            row.push(field);
            field = '';
        } else if (char === '\n' || char === '\r') {
            if (char === '\r' && text[i + 1] === '\n') i++;
            row.push(field);
            rows.push(row);
            row = [];
            field = '';
        } else {
            field += char;
        }
    }
    if (field !== '' || row.length) {
        row.push(field);
        rows.push(row);
    }
    return rows;
}

function readText(path: string, kind: string): string {
    try {
        return readFileSync(path, 'utf8').replace(/^\uFEFF/, '');
    } catch {
        throw new UnreadableFileError(`The ${kind} file could not be opened.`);
    }
}

/**
 * Yield each CSV data row as an object keyed by the header row, with its 1-based
 * line number (the header is line 1). Blank values become null.
 */
export function* csvRows(path: string, required: string[] = []): Generator<[number, Record<string, string | null>]> {
    const rows = parseCsv(readText(path, 'CSV'));
    const headerRow = rows.shift();
    if (!headerRow || (headerRow.length === 1 && headerRow[0].trim() === '')) {
        throw new UnreadableFileError('The CSV file is empty or has no header row.');
    }
    const headers = headerRow.map((h) => h.trim());
    const missing = required.filter((column) => !headers.includes(column));
    if (missing.length) {
        throw new UnreadableFileError(
            `The CSV file is missing the required column${missing.length === 1 ? '' : 's'}: ${missing.join(', ')}. ` +
                "Check that the file is an export in the selected CRM's format.",
        );
    }
    let line = 1;
    for (const values of rows) {
        line++;
        if (values.length === 1 && values[0].trim() === '') continue;
        const record: Record<string, string | null> = {};
        headers.forEach((header, index) => {
            const value = values[index]?.trim();
            record[header] = value === undefined || value === '' ? null : value;
        });
        yield [line, record];
    }
}

function csvField(value: string | number | null | undefined): string {
    if (value === null || value === undefined) return '';
    const text = String(value);
    return /[",\r\n]/.test(text) || text.startsWith(' ') ? `"${text.replace(/"/g, '""')}"` : text;
}

export function writeCsv(path: string, rows: Record<string, string | number | null>[]): void {
    const headers = Object.keys(rows[0] ?? {});
    const lines = [headers.map(csvField).join(','), ...rows.map((row) => headers.map((h) => csvField(row[h])).join(','))];
    writeFileSync(path, lines.join('\n') + '\n');
}

/**
 * Decode a JSON file and return the records at one of the given keys
 * (or the document itself when it is a top-level list).
 */
export function jsonRecords(path: string, collectionKeys: string[]): unknown[] {
    const text = readText(path, 'JSON');
    let document: unknown;
    try {
        document = JSON.parse(text);
    } catch (error) {
        throw new UnreadableFileError(`The file is not valid JSON: ${(error as Error).message}`);
    }
    if (Array.isArray(document)) return document;
    if (document && typeof document === 'object') {
        for (const key of collectionKeys) {
            const value = (document as Record<string, unknown>)[key];
            if (Array.isArray(value)) return value;
        }
    }
    throw new UnreadableFileError(`No records were found. Expected a JSON list or an object containing "${collectionKeys.join('" or "')}".`);
}

/** JSON records keyed by 1-based position; a non-object record is flagged so it can be rejected. */
export function* jsonRows(path: string, collectionKeys: string[]): Generator<[number, Record<string, any>]> {
    const records = jsonRecords(path, collectionKeys);
    for (let i = 0; i < records.length; i++) {
        const record = records[i];
        yield [i + 1, record && typeof record === 'object' && !Array.isArray(record) ? (record as Record<string, any>) : { _invalid: record }];
    }
}
