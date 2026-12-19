/** Small, forgiving converters for loosely typed CRM values. */

export function str(value: unknown): string | null {
    if (value === null || value === undefined || typeof value === 'object') return null;
    const text = String(value).trim();
    return text === '' ? null : text;
}

export function int(value: unknown): number | null {
    const text = str(value);
    if (text === null) return null;
    const clean = text.replace(/[^0-9.-]/g, '');
    if (clean === '' || Number.isNaN(Number(clean))) return null;
    return Math.round(Number(clean));
}

/** "£325,000.00" -> 325000 */
export const money = int;

/** Booleans as CRMs write them: true/false, 1/0, yes/no, on/off and Y/N. */
export function bool(value: unknown): boolean {
    if (typeof value === 'boolean') return value;
    if (typeof value === 'number') return value === 1;
    const text = String(value ?? '')
        .trim()
        .toLowerCase();
    return ['1', 'true', 'yes', 'on', 'y'].includes(text);
}

/**
 * Parse a date. With a format ("Y-m-d", "d/m/Y", "d/m/Y H:i") the value must match it;
 * without one, ISO-8601 and "Y-m-d H:i:s" are accepted. Values are treated as UTC.
 * Returns a Date, or null when the value is empty or invalid.
 */
export function date(value: unknown, format?: 'Y-m-d' | 'd/m/Y' | 'd/m/Y H:i'): Date | null {
    const text = str(value);
    if (text === null) return null;
    let match: RegExpMatchArray | null;
    let result: Date;
    if (format === 'Y-m-d') {
        if (!(match = text.match(/^(\d{4})-(\d{2})-(\d{2})$/))) return null;
        result = new Date(Date.UTC(+match[1], +match[2] - 1, +match[3]));
        if (result.getUTCDate() !== +match[3]) return null;
    } else if (format === 'd/m/Y') {
        if (!(match = text.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/))) return null;
        result = new Date(Date.UTC(+match[3], +match[2] - 1, +match[1]));
        if (result.getUTCDate() !== +match[1]) return null;
    } else if (format === 'd/m/Y H:i') {
        if (!(match = text.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4}) (\d{1,2}):(\d{2})$/))) return null;
        result = new Date(Date.UTC(+match[3], +match[2] - 1, +match[1], +match[4], +match[5]));
    } else {
        const normalised = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}(:\d{2})?$/.test(text) ? `${text.replace(' ', 'T')}Z` : text;
        result = new Date(/^\d{4}-\d{2}-\d{2}$/.test(normalised) ? `${normalised}T00:00:00Z` : normalised);
    }
    return Number.isNaN(result.getTime()) ? null : result;
}

const TITLES = ['Mr', 'Mrs', 'Ms', 'Miss', 'Dr', 'Prof', 'Mx', 'Sir', 'Lady', 'Rev'];

/** "Mrs Jane Ann Smith" -> { title: Mrs, first_name: Jane Ann, last_name: Smith } */
export function splitName(fullName: string | null): { title: string | null; first_name: string | null; last_name: string | null } {
    const parts = String(fullName ?? '')
        .trim()
        .split(/\s+/)
        .filter((p) => p !== '');
    let title: string | null = null;
    if (parts.length) {
        const candidate = (parts[0].charAt(0).toUpperCase() + parts[0].slice(1).toLowerCase()).replace(/\.$/, '');
        if (TITLES.includes(candidate)) {
            title = candidate;
            parts.shift();
        }
    }
    let last = parts.length > 1 ? parts.pop()! : null;
    let first = parts.length ? parts.join(' ') : null;
    if (first !== null && last === null) [first, last] = [null, first];
    return { title, first_name: first, last_name: last };
}

/** Date helpers used by the generators and formatters (all UTC). */
export function ymd(value: Date | null | undefined): string | null {
    return value ? value.toISOString().slice(0, 10) : null;
}

export function dmy(value: Date | null | undefined, withTime = false): string | null {
    if (!value) return null;
    const pad = (n: number) => String(n).padStart(2, '0');
    const day = `${pad(value.getUTCDate())}/${pad(value.getUTCMonth() + 1)}/${value.getUTCFullYear()}`;
    return withTime ? `${day} ${pad(value.getUTCHours())}:${pad(value.getUTCMinutes())}` : day;
}

export function ymdHis(value: Date | null | undefined): string | null {
    return value ? value.toISOString().slice(0, 19).replace('T', ' ') : null;
}

export function isoZulu(value: Date | null | undefined): string | null {
    return value ? `${value.toISOString().slice(0, 19)}Z` : null;
}

export function addDays(value: Date, days: number): Date {
    return new Date(value.getTime() + days * 86_400_000);
}

export function startOfDay(value: Date): Date {
    return new Date(Date.UTC(value.getUTCFullYear(), value.getUTCMonth(), value.getUTCDate()));
}
