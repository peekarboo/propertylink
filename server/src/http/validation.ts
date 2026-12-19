/**
 * A small declarative validator with Laravel-style messages, keyed by field path
 * ("address.postcode", "credentials.api_key"). Rules run in order; the first failing
 * rule for a field produces its message.
 */

export type Data = Record<string, any>;

export interface Rule {
    /** Return an error message, or null when valid. `value` has already been normalised. */
    check(value: any, field: string, data: Data): string | null;
}

export interface FieldSpec {
    rules: Rule[];
    /** Present-but-empty becomes null and skips the remaining rules. */
    nullable?: boolean;
    /** Skip the field entirely when it is absent from the input. */
    sometimes?: boolean;
    /** Field label used in messages (defaults to the last path segment with spaces). */
    label?: string;
    /** Custom messages keyed by rule name. */
    messages?: Record<string, string>;
}

export type Schema = Record<string, FieldSpec>;

export class ValidationError extends Error {
    constructor(readonly errors: Record<string, string[]>) {
        super(Object.values(errors)[0]?.[0] ?? 'The given data was invalid.');
    }

    static withMessages(errors: Record<string, string | string[]>): ValidationError {
        return new ValidationError(Object.fromEntries(Object.entries(errors).map(([k, v]) => [k, Array.isArray(v) ? v : [v]])));
    }
}

export function get(data: Data, path: string): any {
    return path.split('.').reduce<any>((value, key) => (value && typeof value === 'object' ? value[key] : undefined), data);
}

function has(data: Data, path: string): boolean {
    const parts = path.split('.');
    let value: any = data;
    for (const part of parts) {
        if (!value || typeof value !== 'object' || !(part in value)) return false;
        value = value[part];
    }
    return true;
}

function set(target: Data, path: string, value: any): void {
    const parts = path.split('.');
    let node = target;
    for (const part of parts.slice(0, -1)) node = node[part] ??= {};
    node[parts[parts.length - 1]] = value;
}

const isEmpty = (value: unknown) =>
    value === undefined || value === null || (typeof value === 'string' && value.trim() === '') || (Array.isArray(value) && value.length === 0);

const labelOf = (field: string, spec: FieldSpec) => spec.label ?? field.split('.').pop()!.replace(/_/g, ' ');

type Named = Rule & { name: string };
const PRESENCE = ['required', 'required_with', 'required_without', 'prohibited'];
const rule = (name: string, check: Rule['check']): Named => ({ name, check });

export function isEmail(value: string): boolean {
    return /^[^\s@"(),:;<>[\\\]]+@[^\s@"(),:;<>[\\\]]+\.[^\s@"(),:;<>[\\\]]+$/.test(value) && value.length <= 254;
}

/* ---------------------------------------------------------------- rules */

export const required = rule('required', (v, f) => (isEmpty(v) ? `The ${f} field is required.` : null));
export const requiredIf = (condition: (data: Data) => boolean) =>
    rule('required', (v, f, d) => (condition(d) && isEmpty(v) ? `The ${f} field is required.` : null));
export const requiredWith = (other: string) =>
    rule('required_with', (v, f, d) =>
        !isEmpty(get(d, other)) && isEmpty(v) ? `The ${f} field is required when ${other.replace(/_/g, ' ')} is present.` : null,
    );
export const requiredWithout = (others: string[], message?: string) =>
    rule('required_without', (v, f, d) =>
        isEmpty(v) && others.every((o) => isEmpty(get(d, o)))
            ? (message ?? `The ${f} field is required when ${others.map((o) => o.split('.').pop()!.replace(/_/g, ' ')).join(' / ')} is not present.`)
            : null,
    );
export const prohibited = rule('prohibited', (v, f) => (isEmpty(v) ? null : `The ${f} field is prohibited.`));

export const string = rule('string', (v, f) => (typeof v === 'string' ? null : `The ${f} field must be a string.`));
export const max = (n: number) =>
    rule('max', (v, f) => (typeof v === 'string' && v.length > n ? `The ${f} field must not be greater than ${n} characters.` : null));
export const integer = rule('integer', (v, f) => (Number.isInteger(v) ? null : `The ${f} field must be an integer.`));
export const numeric = rule('numeric', (v, f) => (typeof v === 'number' && Number.isFinite(v) ? null : `The ${f} field must be a number.`));
export const between = (min: number, maxValue: number) =>
    rule('between', (v, f) => (typeof v === 'number' && (v < min || v > maxValue) ? `The ${f} field must be between ${min} and ${maxValue}.` : null));
export const boolean = rule('boolean', (v, f) => (typeof v === 'boolean' ? null : `The ${f} field must be true or false.`));
export const email = rule('email', (v, f) => (typeof v === 'string' && isEmail(v) ? null : `The ${f} field must be a valid email address.`));
export const url = rule('url', (v, f) => {
    try {
        const parsed = new URL(String(v));
        return ['http:', 'https:'].includes(parsed.protocol) ? null : `The ${f} field must be a valid URL.`;
    } catch {
        return `The ${f} field must be a valid URL.`;
    }
});
export const matches = (pattern: RegExp) => rule('regex', (v, f) => (pattern.test(String(v)) ? null : `The ${f} field format is invalid.`));
export const oneOf = (values: readonly string[]) => rule('in', (v, f) => (values.includes(String(v)) ? null : `The selected ${f} is invalid.`));
export const date = rule('date', (v, f) => (typeof v === 'string' && !Number.isNaN(Date.parse(v)) ? null : `The ${f} field must be a valid date.`));
export const array = rule('array', (v, f) => (v && typeof v === 'object' ? null : `The ${f} field must be an array.`));
export const confirmed = rule('confirmed', (v, f, d) =>
    v === d[`${f.replace(/ /g, '_')}_confirmation`] ? null : `The ${f} field confirmation does not match.`,
);
export const minLength = (n: number) =>
    rule('min', (v, f) => (typeof v === 'string' && v.length < n ? `The ${f} field must be at least ${n} characters.` : null));
export const custom = (name: string, check: Rule['check']) => rule(name, check);

/* ---------------------------------------------------------------- normalising */

/** Form and multipart input arrives as strings: coerce values for the rules that expect other types. */
function normalise(value: any, rules: Rule[]): any {
    const names = new Set(rules.map((r) => (r as Named).name));
    if (typeof value === 'string') {
        const trimmed = value.trim();
        if ((names.has('integer') || names.has('numeric') || names.has('between')) && trimmed !== '' && !Number.isNaN(Number(trimmed)))
            return Number(trimmed);
        if (names.has('boolean')) {
            if (['1', 'true', 'on', 'yes'].includes(trimmed.toLowerCase())) return true;
            if (['0', 'false', 'off', 'no', ''].includes(trimmed.toLowerCase())) return false;
        }
        return names.has('string') && !names.has('confirmed') ? trimmed : value;
    }
    if (typeof value === 'number' && names.has('boolean') && (value === 0 || value === 1)) return value === 1;
    return value;
}

/**
 * Validate input against a schema. Returns only the declared fields (with normalised
 * values); throws ValidationError with every field's first message.
 */
export function validate(input: Data, schema: Schema): Data {
    const errors: Record<string, string[]> = {};
    const output: Data = {};
    const working: Data = structuredClone(input ?? {});

    // Normalise first so cross-field rules see coerced values.
    for (const [field, spec] of Object.entries(schema)) {
        if (has(working, field)) set(working, field, normalise(get(working, field), spec.rules));
    }

    for (const [field, spec] of Object.entries(schema)) {
        const present = has(working, field);
        if (spec.sometimes && !present) continue;
        const value = get(working, field);
        if (isEmpty(value)) {
            // Empty values only face presence rules (required, required_with, prohibited...).
            const presence = spec.rules.filter((r) => PRESENCE.includes((r as Named).name));
            const failing = presence.find((r) => r.check(value, labelOf(field, spec), working));
            if (failing) {
                errors[field] = [spec.messages?.[(failing as Named).name] ?? failing.check(value, labelOf(field, spec), working)!];
            } else if (present) {
                set(output, field, spec.nullable || value === null || typeof value === 'string' ? null : value);
            }
            continue;
        }
        for (const r of spec.rules) {
            const message = r.check(value, labelOf(field, spec), working);
            if (message) {
                errors[field] = [spec.messages?.[(r as Named).name] ?? message];
                break;
            }
        }
        if (!errors[field] && present) set(output, field, value);
    }
    if (Object.keys(errors).length) throw new ValidationError(errors);
    return output;
}
