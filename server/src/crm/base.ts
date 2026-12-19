import { config } from '../config.js';
import type { CrmProvider, PropertyStatus } from '../domain/enums.js';
import { CRM_PROVIDERS } from '../domain/enums.js';
import { CrmApiError, MappingError } from './errors.js';
import type { ApiPage, ConnectionDetails, ConnectionTestResult, CredentialField, CrmAdapter, PropertyRecord, RawRecord } from './types.js';

/** Shared adapter behaviour: HTTP calls, error translation and status mapping. */
export abstract class BaseAdapter implements CrmAdapter {
    abstract provider: CrmProvider;
    abstract description: string;
    abstract credentialFields: CredentialField[];
    abstract propertyReferencePattern: RegExp;
    abstract exampleReference: string;
    abstract statusMap: Record<string, PropertyStatus>;

    protected abstract readCsv(path: string): Iterable<[number, RawRecord]>;
    protected abstract readJson(path: string): Iterable<[number, RawRecord]>;
    abstract toPropertyRecord(raw: RawRecord): PropertyRecord;
    abstract referenceOf(raw: RawRecord): string | null;
    abstract fetchPage(connection: ConnectionDetails, cursor: string | null): Promise<ApiPage>;

    get label(): string {
        return CRM_PROVIDERS[this.provider];
    }

    readFile(path: string, type: 'csv' | 'json'): Iterable<[number, RawRecord]> {
        return type === 'csv' ? this.readCsv(path) : this.readJson(path);
    }

    defaultBaseUrl(): string {
        return `${config.crm.simulatorUrl}/${this.provider}`;
    }

    async testConnection(connection: ConnectionDetails): Promise<ConnectionTestResult> {
        try {
            const page = await this.fetchPage(connection, null);
            return { successful: true, message: `Connected to ${this.label} successfully.`, availableRecords: page.total ?? page.records.length };
        } catch (error) {
            if (error instanceof CrmApiError) return { successful: false, message: error.message, availableRecords: null };
            throw error;
        }
    }

    protected credential(connection: ConnectionDetails, key: string): string | null {
        const value = connection.credentials[key];
        return typeof value === 'string' && value !== '' ? value : null;
    }

    protected requireCredentials(connection: ConnectionDetails, ...keys: string[]): void {
        const missing = keys.filter((key) => this.credential(connection, key) === null);
        if (missing.length) throw new CrmApiError(`Missing credentials: ${missing.join(', ')}.`);
    }

    /** GET a JSON document from the provider API, translating failures into CrmApiError. */
    protected async getJson(
        connection: ConnectionDetails,
        path: string,
        query: Record<string, string | number | null | undefined>,
        headers: Record<string, string>,
    ): Promise<RawRecord> {
        const base = (connection.base_url || this.defaultBaseUrl()).replace(/\/$/, '');
        const params = new URLSearchParams();
        for (const [key, value] of Object.entries(query)) if (value !== null && value !== undefined && value !== '') params.set(key, String(value));
        const url = `${base}${path}${params.size ? `?${params}` : ''}`;
        let response: Response;
        try {
            response = await fetch(url, {
                headers: { Accept: 'application/json', ...headers },
                signal: AbortSignal.timeout(config.crm.httpTimeoutMs),
            });
        } catch (error) {
            const reason = error instanceof Error ? ((error.cause as Error | undefined)?.message ?? error.message) : String(error);
            throw new CrmApiError(`Could not reach ${this.label}: ${reason}`);
        }
        if (response.status === 401 || response.status === 403) {
            throw new CrmApiError(`${this.label} rejected the credentials (HTTP ${response.status}).`);
        }
        if (!response.ok) throw new CrmApiError(`${this.label} returned HTTP ${response.status}.`);
        let body: unknown;
        try {
            body = await response.json();
        } catch {
            body = null;
        }
        if (!body || typeof body !== 'object' || Array.isArray(body)) {
            throw new CrmApiError(`${this.label} returned a response that was not JSON.`);
        }
        return body as RawRecord;
    }

    protected mapStatus(external: string | null): PropertyStatus {
        const status = this.statusMap[external ?? ''];
        if (!status) throw MappingError.because(`Unrecognised ${this.label} status "${external ?? ''}".`);
        return status;
    }

    protected mapOptional<T>(map: Record<string, T>, value: string | null, field: string): T | null {
        if (value === null || value === '') return null;
        if (!(value in map)) throw MappingError.because(`Unrecognised ${field} value "${value}".`);
        return map[value];
    }
}

/** Reverse lookup: the provider value for an internal value, or null. */
export function keyFor<T>(map: Record<string, T>, value: T | null | undefined): string | null {
    if (value === null || value === undefined) return null;
    return Object.keys(map).find((key) => map[key] === value) ?? null;
}

/** Clamp a query-string integer into a range, using a default when it is not an integer. */
export function clamp(value: string | undefined, fallback: number, min: number, max: number): number {
    if (value === undefined || !/^-?\d+$/.test(value.trim())) return fallback;
    return Math.max(min, Math.min(max, Number.parseInt(value, 10)));
}
