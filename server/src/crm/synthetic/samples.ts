import { existsSync, mkdirSync, readFileSync, realpathSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { config } from '../../config.js';
import { CRM_PROVIDERS, type CrmProvider } from '../../domain/enums.js';
import { addDays } from '../../domain/values.js';
import { writeCsv } from '../files.js';
import { formatterFor, providers } from '../registry.js';
import type { CrmFormatter, PropertyRecord, RawRecord } from '../types.js';
import { cloneRecord, PortfolioGenerator } from './portfolio.js';

export interface SampleEntry {
    file: string;
    provider: CrmProvider;
    format: 'csv' | 'json';
    records: number;
    invalid_records: number;
    description: string;
    size?: number;
}

/** The downloadable synthetic sample datasets in database/sample-data. */
export function sampleCatalogue(): SampleEntry[] {
    const manifest = path.join(config.sampleDataDir, 'manifest.json');
    if (!existsSync(manifest)) return [];
    const entries: SampleEntry[] = JSON.parse(readFileSync(manifest, 'utf8')).files ?? [];
    return entries.flatMap((entry) => {
        const file = samplePath(entry.file);
        return file ? [{ ...entry, size: statSync(file).size }] : [];
    });
}

/** Resolve a catalogue file safely; null if it does not exist or escapes the directory. */
export function samplePath(file: string): string | null {
    if (!/^[a-z0-9-]+\/[a-z0-9-]+\.(csv|json)$/.test(file)) return null;
    const candidate = path.join(config.sampleDataDir, file);
    if (!existsSync(candidate)) return null;
    const root = realpathSync(config.sampleDataDir);
    const real = realpathSync(candidate);
    return real.startsWith(root + path.sep) && statSync(real).isFile() ? real : null;
}

const RECORDS_PER_FILE = 150;
const OVERLAP_RECORDS = 40;
const FILE_NAMES: Record<CrmProvider, string> = { estateconnect: 'properties', propertyflow: 'listings', realtybase: 'properties' };

/**
 * Writes the sample datasets. For each provider: a JSON export, a CSV export and an
 * "update" export that changes some records and adds new ones. Each export contains a
 * few deliberately invalid records so rejection handling can be seen. overlap/ holds
 * the same physical properties as exported by all three providers.
 */
export function buildSampleDatasets(directory = config.sampleDataDir): SampleEntry[] {
    mkdirSync(directory, { recursive: true });
    const manifest: SampleEntry[] = [];
    const writeJson = (file: string, data: unknown) => writeFileSync(file, JSON.stringify(data, null, 4) + '\n');

    providers().forEach((provider, index) => {
        const formatter = formatterFor(provider);
        const name = FILE_NAMES[provider];
        const dir = path.join(directory, provider);
        mkdirSync(dir, { recursive: true });
        const label = CRM_PROVIDERS[provider];

        // Sequence ranges well away from the seeded portfolios so sample imports add new records.
        const records = new PortfolioGenerator(700 + index).generate(RECORDS_PER_FILE, formatter, 8001, 30001);
        const invalid = invalidRecords(records, formatter);
        const json = formatter.toJsonDocument([...records, ...invalid]);
        breakStatus(provider, json, formatter);
        writeJson(path.join(dir, `${name}.json`), json);
        manifest.push({
            file: `${provider}/${name}.json`,
            provider,
            format: 'json',
            records: records.length + invalid.length + 1,
            invalid_records: invalid.length + 1,
            description: `${label} JSON export: ${records.length} valid records, ${invalid.length + 1} invalid records (missing postcode, bad reference, too many bedrooms, invalid owner email, unknown status).`,
        });

        writeCsv(path.join(dir, `${name}.csv`), formatter.toCsvRows([...records, ...invalid]));
        manifest.push({
            file: `${provider}/${name}.csv`,
            provider,
            format: 'csv',
            records: records.length + invalid.length,
            invalid_records: invalid.length,
            description: `${label} CSV export of the same records, in its flat CSV layout. Importing after the JSON file shows them as unchanged.`,
        });

        const fresh = new PortfolioGenerator(800 + index).generate(10, formatter, 8001 + RECORDS_PER_FILE + 50, 31001);
        const updated = updates(records, fresh);
        writeJson(path.join(dir, `${name}-update.json`), formatter.toJsonDocument(updated));
        manifest.push({
            file: `${provider}/${name}-update.json`,
            provider,
            format: 'json',
            records: updated.length,
            invalid_records: 0,
            description: `${label} follow-up export: 25 existing records with price or status changes plus 10 new records. Import after ${name}.json.`,
        });
    });

    const formatters = Object.fromEntries(providers().map((p) => [p, formatterFor(p)]));
    const overlap = new PortfolioGenerator(950).overlapping(OVERLAP_RECORDS, formatters);
    mkdirSync(path.join(directory, 'overlap'), { recursive: true });
    for (const [provider, records] of Object.entries(overlap) as [CrmProvider, PropertyRecord[]][]) {
        writeJson(path.join(directory, 'overlap', `${provider}.json`), formatterFor(provider).toJsonDocument(records));
        manifest.push({
            file: `overlap/${provider}.json`,
            provider,
            format: 'json',
            records: records.length,
            invalid_records: 0,
            description: `The same ${records.length} physical properties as held in ${CRM_PROVIDERS[provider]}, with its own identifiers and address format. Matching across providers is a future extension.`,
        });
    }

    writeJson(path.join(directory, 'manifest.json'), {
        description: 'Synthetic PropertyLink sample datasets. All names, contact details, UPRNs and identifiers are fictional.',
        files: manifest,
    });
    return manifest;
}

function invalidRecords(records: PropertyRecord[], formatter: CrmFormatter): PropertyRecord[] {
    const invalid: PropertyRecord[] = [];
    const missingPostcode = cloneRecord(records[3]);
    missingPostcode.externalReference = formatter.propertyReference(9901);
    missingPostcode.address.postcode = null;
    invalid.push(missingPostcode);

    const badReference = cloneRecord(records[5]);
    badReference.externalReference = 'LEGACY/0042';
    invalid.push(badReference);

    const tooManyBedrooms = cloneRecord(records[7]);
    tooManyBedrooms.externalReference = formatter.propertyReference(9903);
    tooManyBedrooms.bedrooms = 45;
    invalid.push(tooManyBedrooms);

    const badEmail = cloneRecord(records[11]);
    badEmail.externalReference = formatter.propertyReference(9904);
    if (badEmail.owners.length) {
        badEmail.owners[0].email = 'not-an-email';
        invalid.push(badEmail);
    }
    return invalid;
}

/** Append one record with a status value the provider does not define. */
function breakStatus(provider: CrmProvider, document: RawRecord, formatter: CrmFormatter): void {
    const collection = { estateconnect: 'properties', propertyflow: 'data', realtybase: 'value' }[provider];
    const record = structuredClone(document[collection][0]);
    if (provider === 'estateconnect') {
        record.propertyId = formatter.propertyReference(9905);
        record.marketing.status = 'Archived';
    } else if (provider === 'propertyflow') {
        record.listing_id = Number(formatter.propertyReference(9905));
        record.status = 'ARCHIVED';
    } else {
        record.PropertyGuid = `{${formatter.propertyReference(9905)}}`;
        record.StatusCode = 99;
    }
    document[collection].push(record);
}

function updates(records: PropertyRecord[], fresh: PropertyRecord[]): PropertyRecord[] {
    const changed = records.slice(0, 25).map((original, i) => {
        const record = cloneRecord(original);
        record.updatedAt = record.updatedAt ? addDays(record.updatedAt, 14) : null;
        if (record.askingPrice && i % 2 === 0) record.askingPrice = Math.round((record.askingPrice * 0.96) / 5000) * 5000;
        else if (record.status === 'for_sale') record.status = 'under_offer';
        else if (record.status === 'to_let') record.status = 'let_agreed';
        else if (record.rentalPrice) record.rentalPrice += 50;
        else record.status = 'withdrawn';
        return record;
    });
    return [...changed, ...fresh];
}
