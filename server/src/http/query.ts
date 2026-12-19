import type { Request } from 'express';
import { db, placeholders, type Row, type Value } from '../db/database.js';

/** A minimal SQL query builder: parameterised WHERE clauses, whitelisted sorting and pagination. */
export class Query {
    private wheres: { sql: string; params: Value[] }[] = [];
    private orders: string[] = [];
    private selects: string[];

    constructor(
        private from: string,
        select = '*',
    ) {
        this.selects = [select];
    }

    select(sql: string): this {
        this.selects.push(sql);
        return this;
    }

    where(sql: string, params: Value[] = []): this {
        this.wheres.push({ sql, params });
        return this;
    }

    whereIn(column: string, values: Value[]): this {
        return values.length ? this.where(`${column} IN (${placeholders(values.length)})`, values) : this.where('1 = 0');
    }

    when<T>(value: T | undefined | null | '', callback: (q: this, value: T) => void): this {
        if (value !== undefined && value !== null && value !== '') callback(this, value as T);
        return this;
    }

    orderBy(expression: string, direction: 'asc' | 'desc' = 'asc'): this {
        this.orders.push(`${expression} ${direction.toUpperCase()}`);
        return this;
    }

    private whereSql(): { sql: string; params: Value[] } {
        if (!this.wheres.length) return { sql: '', params: [] };
        return { sql: ` WHERE ${this.wheres.map((w) => `(${w.sql})`).join(' AND ')}`, params: this.wheres.flatMap((w) => w.params) };
    }

    toSql(limit?: number, offset?: number): { sql: string; params: Value[] } {
        const where = this.whereSql();
        let sql = `SELECT ${this.selects.join(', ')} FROM ${this.from}${where.sql}`;
        if (this.orders.length) sql += ` ORDER BY ${this.orders.join(', ')}`;
        if (limit !== undefined) sql += ` LIMIT ${Math.floor(limit)} OFFSET ${Math.floor(offset ?? 0)}`;
        return { sql, params: where.params };
    }

    all<T = Row>(limit?: number): T[] {
        const { sql, params } = this.toSql(limit);
        return db().all<T>(sql, params);
    }

    first<T = Row>(): T | undefined {
        return this.all<T>(1)[0];
    }

    count(): number {
        const where = this.whereSql();
        return Number(db().value(`SELECT COUNT(*) FROM ${this.from}${where.sql}`, where.params) ?? 0);
    }

    page<T = Row>(page: number, perPage: number): { rows: T[]; total: number } {
        const total = this.count();
        const { sql, params } = this.toSql(perPage, (page - 1) * perPage);
        return { rows: db().all<T>(sql, params), total };
    }
}

export const PER_PAGE_OPTIONS = [10, 25, 50, 100];

/** The page size requested: the UI offers PER_PAGE_OPTIONS; API clients may ask for any size up to the largest. */
export function perPage(req: Request, fallback = 25): number {
    const value = Number.parseInt(String(req.query.per_page ?? ''), 10);
    return value >= 1 && value <= Math.max(...PER_PAGE_OPTIONS) ? value : fallback;
}

export function currentPage(req: Request): number {
    const value = Number.parseInt(String(req.query.page ?? ''), 10);
    return value >= 1 ? value : 1;
}

/** Apply whitelisted sorting (with a stable id tie-break) and return the sort state for the UI. */
export function sort(
    query: Query,
    req: Request,
    sortable: Record<string, string>,
    defaultKey: string,
    defaultDirection: 'asc' | 'desc' = 'desc',
    idColumn = 'id',
) {
    let key = typeof req.query.sort === 'string' ? req.query.sort : defaultKey;
    let direction: 'asc' | 'desc' = String(req.query.direction ?? defaultDirection).toLowerCase() === 'asc' ? 'asc' : 'desc';
    if (!(key in sortable)) {
        key = defaultKey;
        direction = defaultDirection;
    }
    query.orderBy(sortable[key], direction).orderBy(idColumn, direction);
}

export function sortState(req: Request, defaultKey: string, defaultDirection: 'asc' | 'desc' = 'desc') {
    return { sort: req.query.sort ?? defaultKey, direction: req.query.direction ?? defaultDirection, per_page: perPage(req) };
}

/** Query-string values for the listed filters, without blanks. */
export function filters(req: Request, keys: string[]): Record<string, string | string[]> {
    const result: Record<string, string | string[]> = {};
    for (const key of keys) {
        const value = req.query[key];
        if (typeof value === 'string' && value !== '') result[key] = value;
        else if (Array.isArray(value) && value.length) result[key] = value.map(String);
    }
    return result;
}

function pageUrl(req: Request, page: number): string {
    const origin = `${req.protocol}://${req.get('host')}`;
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(req.query)) {
        if (key === 'page') continue;
        if (Array.isArray(value)) value.forEach((v) => params.append(key, String(v)));
        else if (value !== undefined) params.set(key, String(value));
    }
    params.set('page', String(page));
    return `${origin}${req.baseUrl}${req.path}?${params}`;
}

/** Laravel's sliding window of page links: all pages when there are few, otherwise ends plus a window. */
function window(current: number, last: number): (number | '...')[] {
    const onEachSide = 3;
    const range = (from: number, to: number) => Array.from({ length: Math.max(0, to - from + 1) }, (_, i) => from + i);
    if (last < onEachSide * 2 + 8) return range(1, last);
    if (current <= onEachSide * 2) return [...range(1, onEachSide * 2 + 2), '...', last - 1, last];
    if (current > last - onEachSide * 2) return [1, 2, '...', ...range(last - (onEachSide * 2 + 1), last)];
    return [1, 2, '...', ...range(current - onEachSide, current + onEachSide), '...', last - 1, last];
}

export interface Paginated<T> {
    data: T[];
    current_page: number;
    last_page: number;
    per_page: number;
    from: number | null;
    to: number | null;
    total: number;
    path: string;
    first_page_url: string;
    last_page_url: string;
    prev_page_url: string | null;
    next_page_url: string | null;
    links: { url: string | null; label: string; active: boolean }[];
}

/** Paginate a query into Laravel's paginator shape (which the Vue tables expect). */
export function paginate<T, R = Row>(query: Query, req: Request, size: number, map: (rows: R[]) => T[]): Paginated<T> {
    const page = currentPage(req);
    const { rows, total } = query.page<R>(page, size);
    const last = Math.max(1, Math.ceil(total / size));
    const data = map(rows);
    const links = [
        { url: page > 1 ? pageUrl(req, page - 1) : null, label: '&laquo; Previous', active: false },
        ...window(page, last).map((item) =>
            item === '...' ? { url: null, label: '...', active: false } : { url: pageUrl(req, item), label: String(item), active: item === page },
        ),
        { url: page < last ? pageUrl(req, page + 1) : null, label: 'Next &raquo;', active: false },
    ];
    return {
        data,
        current_page: page,
        last_page: last,
        per_page: size,
        from: data.length ? (page - 1) * size + 1 : null,
        to: data.length ? (page - 1) * size + data.length : null,
        total,
        path: `${req.protocol}://${req.get('host')}${req.baseUrl}${req.path}`,
        first_page_url: pageUrl(req, 1),
        last_page_url: pageUrl(req, last),
        prev_page_url: page > 1 ? pageUrl(req, page - 1) : null,
        next_page_url: page < last ? pageUrl(req, page + 1) : null,
        links,
    };
}

/** The API's resource-collection shape: { data, links, meta }. */
export function apiCollection<T>(paginator: Paginated<T>) {
    const { data, links, ...meta } = paginator;
    return {
        data,
        links: { first: meta.first_page_url, last: meta.last_page_url, prev: meta.prev_page_url, next: meta.next_page_url },
        meta: {
            current_page: meta.current_page,
            from: meta.from,
            last_page: meta.last_page,
            links,
            path: meta.path,
            per_page: meta.per_page,
            to: meta.to,
            total: meta.total,
        },
    };
}
