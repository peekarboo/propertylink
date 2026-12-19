import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync, type StatementSync } from 'node:sqlite';
import { config } from '../config.js';
import { SCHEMA } from './schema.js';

export type Value = string | number | bigint | boolean | null | undefined | Date;
export type Row = Record<string, any>;

function bind(value: Value): string | number | bigint | null {
    if (value === undefined || value === null) return null;
    if (typeof value === 'boolean') return value ? 1 : 0;
    if (value instanceof Date) return toDbDate(value);
    return value;
}

/** Timestamps are stored as UTC "YYYY-MM-DD HH:MM:SS" text, which sorts and compares correctly. */
export function toDbDate(date: Date): string {
    return date.toISOString().slice(0, 19).replace('T', ' ');
}

export function now(): string {
    return toDbDate(new Date());
}

/** "2026-01-02 10:00:00" -> "2026-01-02T10:00:00+00:00", the format the API returns. */
export function iso(value: string | null | undefined): string | null {
    if (!value) return null;
    return value.length === 10 ? `${value}T00:00:00+00:00` : `${value.replace(' ', 'T').slice(0, 19)}+00:00`;
}

/**
 * A thin wrapper around node:sqlite. Every query is parameterised; prepared
 * statements are cached. Transactions are synchronous and never span an await,
 * so concurrent requests cannot interleave inside one.
 */
export class Database {
    readonly raw: DatabaseSync;
    private statements = new Map<string, StatementSync>();
    private depth = 0;

    constructor(file: string) {
        if (file !== ':memory:') mkdirSync(path.dirname(file), { recursive: true });
        this.raw = new DatabaseSync(file);
        this.raw.exec('PRAGMA foreign_keys = ON');
        if (file !== ':memory:') {
            this.raw.exec('PRAGMA journal_mode = WAL');
            this.raw.exec('PRAGMA busy_timeout = 5000');
        }
    }

    private statement(sql: string): StatementSync {
        let statement = this.statements.get(sql);
        if (!statement) {
            statement = this.raw.prepare(sql);
            this.statements.set(sql, statement);
        }
        return statement;
    }

    all<T = Row>(sql: string, params: Value[] = []): T[] {
        return this.statement(sql).all(...params.map(bind)) as T[];
    }

    get<T = Row>(sql: string, params: Value[] = []): T | undefined {
        // StatementSync.get() on early Node 22 releases returns a row of NULLs when nothing
        // matches, so the first row is read from all() instead.
        return this.statement(sql).all(...params.map(bind))[0] as T | undefined;
    }

    value<T = unknown>(sql: string, params: Value[] = []): T | undefined {
        const row = this.get(sql, params);
        return row ? (Object.values(row)[0] as T) : undefined;
    }

    run(sql: string, params: Value[] = []): { changes: number; lastInsertRowid: number } {
        const result = this.statement(sql).run(...params.map(bind));
        return { changes: Number(result.changes), lastInsertRowid: Number(result.lastInsertRowid) };
    }

    exec(sql: string): void {
        this.raw.exec(sql);
    }

    /** INSERT a row from an object and return its id. */
    insert(table: string, values: Record<string, Value>): number {
        const keys = Object.keys(values);
        const sql = `INSERT INTO ${table} (${keys.join(', ')}) VALUES (${keys.map(() => '?').join(', ')})`;
        return this.run(
            sql,
            keys.map((k) => values[k]),
        ).lastInsertRowid;
    }

    /** UPDATE columns of one row by id. */
    update(table: string, id: number, values: Record<string, Value>): void {
        const keys = Object.keys(values);
        if (keys.length === 0) return;
        this.run(`UPDATE ${table} SET ${keys.map((k) => `${k} = ?`).join(', ')} WHERE id = ?`, [...keys.map((k) => values[k]), id]);
    }

    /** Run a callback in a transaction (nested calls use savepoints). */
    transaction<T>(callback: () => T): T {
        const savepoint = `sp_${this.depth}`;
        this.raw.exec(this.depth === 0 ? 'BEGIN' : `SAVEPOINT ${savepoint}`);
        this.depth++;
        try {
            const result = callback();
            if (result instanceof Promise) throw new Error('Database transactions must be synchronous.');
            this.depth--;
            this.raw.exec(this.depth === 0 ? 'COMMIT' : `RELEASE ${savepoint}`);
            return result;
        } catch (error) {
            this.depth--;
            this.raw.exec(this.depth === 0 ? 'ROLLBACK' : `ROLLBACK TO ${savepoint}; RELEASE ${savepoint}`);
            throw error;
        }
    }

    migrate(): void {
        this.raw.exec(SCHEMA);
    }

    /** Drop every table (used by "fresh" and the test suite). */
    wipe(): void {
        this.raw.exec('PRAGMA foreign_keys = OFF');
        const tables = this.all<{ name: string }>("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'");
        for (const { name } of tables) this.raw.exec(`DROP TABLE IF EXISTS "${name}"`);
        this.raw.exec('PRAGMA foreign_keys = ON');
        this.statements.clear();
    }

    close(): void {
        this.statements.clear();
        this.raw.close();
    }
}

let instance: Database | null = null;

export function db(): Database {
    if (!instance) {
        instance = new Database(config.database);
        instance.migrate();
    }
    return instance;
}

/** Replace the shared connection (tests use an in-memory database per file). */
export function useDatabase(database: Database | null): void {
    instance?.close();
    instance = database;
}

/** "?, ?, ?" for an IN (...) list. */
export function placeholders(count: number): string {
    return Array.from({ length: count }, () => '?').join(', ');
}
