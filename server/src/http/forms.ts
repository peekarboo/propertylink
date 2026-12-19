import type { Request } from 'express';
import { adapterFor } from '../crm/registry.js';
import { db, type Row } from '../db/database.js';
import {
    ACTIVITY_TYPES,
    CRM_PROVIDERS,
    OWNER_TYPES,
    PROPERTY_STATUSES,
    PROPERTY_TYPES,
    RENT_FREQUENCIES,
    TENURES,
    USER_ROLES,
    type CrmProvider,
} from '../domain/enums.js';
import { POSTCODE_PATTERN } from '../domain/postcode.js';
import { connectionCredentials } from '../services/records.js';
import { canManageCompanies, company } from './core.js';
import {
    array,
    between,
    boolean,
    custom,
    date,
    email,
    integer,
    matches,
    max,
    minLength,
    numeric,
    oneOf,
    prohibited,
    required,
    requiredIf,
    requiredWith,
    requiredWithout,
    string,
    url,
    validate,
    ValidationError,
    type Data,
    type Schema,
} from './validation.js';

const keys = (o: object) => Object.keys(o);

/* ------------------------------------------------------------------ addresses */

/** Address rules, optionally nested under a prefix such as "address.". */
export function addressSchema(prefix = '', isRequired = true): Schema {
    const premise = ['building_number', 'building_name', 'street', 'address_line_1'].filter((f) => f !== 'street').map((f) => prefix + f);
    const req = isRequired ? [required] : [];
    return {
        [`${prefix}flat_number`]: { nullable: true, rules: [string, max(50)] },
        [`${prefix}building_name`]: { nullable: true, rules: [string, max(191)] },
        [`${prefix}building_number`]: { nullable: true, rules: [string, max(20)] },
        [`${prefix}street`]: {
            nullable: true,
            rules: [...(isRequired ? [requiredWithout(premise, 'Enter a street, building number or building name.')] : []), string, max(191)],
        },
        [`${prefix}address_line_1`]: { nullable: true, rules: [string, max(191)] },
        [`${prefix}address_line_2`]: { nullable: true, rules: [string, max(191)] },
        [`${prefix}address_line_3`]: { nullable: true, rules: [string, max(191)] },
        [`${prefix}locality`]: { nullable: true, rules: [string, max(191)] },
        [`${prefix}town`]: { sometimes: !isRequired, rules: [...req, string, max(191)], messages: { required: 'Enter the town or city.' } },
        [`${prefix}county`]: { nullable: true, rules: [string, max(191)] },
        [`${prefix}postcode`]: {
            sometimes: !isRequired,
            rules: [...req, string, max(12), matches(POSTCODE_PATTERN)],
            messages: { regex: 'Enter a valid UK postcode.', required: 'Enter the postcode.' },
        },
        [`${prefix}uprn`]: { nullable: true, rules: [matches(/^\d{1,12}$/)], messages: { regex: 'The UPRN must be up to 12 digits.' } },
    };
}

export function validateAddress(req: Request, address: Row | null): Data {
    const data = validate(req.body, addressSchema('', !(address && req.method === 'PATCH')));
    if (data.uprn) {
        const clash = db().get('SELECT id FROM addresses WHERE company_id = ? AND uprn = ? AND id != ?', [
            company(req).id,
            data.uprn,
            address?.id ?? 0,
        ]);
        if (clash) throw ValidationError.withMessages({ uprn: 'Another address already has this UPRN.' });
    }
    return data;
}

/* ------------------------------------------------------------------ properties */

const emptyToNull = [
    'asking_price',
    'rental_price',
    'bedrooms',
    'bathrooms',
    'external_reference',
    'source_provider',
    'address_id',
    'rent_frequency',
    'tenure',
    'property_type',
];

export function validateProperty(req: Request, property: Row | null): Data {
    const input = { ...req.body };
    for (const field of emptyToNull) if (input[field] === '') input[field] = null;
    const isUpdate = property !== null;
    const schema: Schema = {
        address_id: { nullable: true, rules: [string] },
        address: {
            sometimes: isUpdate,
            rules: [...(isUpdate ? [] : [requiredWithout(['address_id'], 'Choose an existing address or enter a new one.')]), array],
        },
        source_provider: {
            nullable: true,
            rules: [requiredWith('external_reference'), oneOf(keys(CRM_PROVIDERS))],
            messages: { required_with: 'Choose the CRM that the external reference belongs to.' },
        },
        external_reference: { nullable: true, rules: [string, max(191)] },
        property_type: { nullable: true, rules: [oneOf(keys(PROPERTY_TYPES))] },
        bedrooms: { nullable: true, rules: [integer, between(0, 30)] },
        bathrooms: { nullable: true, rules: [integer, between(0, 20)] },
        tenure: { nullable: true, rules: [oneOf(keys(TENURES))] },
        asking_price: { nullable: true, rules: [integer, between(1, 100_000_000)] },
        rental_price: { nullable: true, rules: [integer, between(1, 1_000_000)] },
        rent_frequency: { nullable: true, rules: [requiredWith('rental_price'), oneOf(keys(RENT_FREQUENCIES))] },
        status: { sometimes: isUpdate, rules: [required, oneOf(keys(PROPERTY_STATUSES))] },
        summary: { nullable: true, rules: [string, max(2000)] },
        listed_at: { nullable: true, rules: [date] },
    };
    if (input.address && typeof input.address === 'object' && !input.address_id) Object.assign(schema, addressSchema('address.'));

    const errors: Record<string, string[]> = {};
    let data: Data = {};
    try {
        data = validate(input, schema);
    } catch (error) {
        if (!(error instanceof ValidationError)) throw error;
        Object.assign(errors, error.errors);
    }
    const companyId = company(req).id;
    if (data.address_id && !db().get('SELECT id FROM addresses WHERE public_id = ? AND company_id = ?', [data.address_id, companyId])) {
        errors.address_id = ['The selected address id is invalid.'];
    }
    if (data.external_reference && !errors.external_reference) {
        const provider = data.source_provider ?? property?.source_provider ?? null;
        const clash = db().get('SELECT id FROM properties WHERE company_id = ? AND source_provider IS ? AND external_reference = ? AND id != ?', [
            companyId,
            provider,
            data.external_reference,
            property?.id ?? 0,
        ]);
        if (clash) errors.external_reference = ['Another property already uses this external reference for the selected CRM.'];
    }
    if (data.listed_at) data.listed_at = new Date(data.listed_at).toISOString().slice(0, 19).replace('T', ' ');
    if (Object.keys(errors).length) throw new ValidationError(errors);
    return data;
}

/* ------------------------------------------------------------------ owners */

export function validateOwner(req: Request, owner: Row | null): Data {
    const body = req.body ?? {};
    const type = body.owner_type ?? owner?.owner_type;
    const schema: Schema = {
        owner_type: { sometimes: !!owner, rules: [required, oneOf(keys(OWNER_TYPES))] },
        title: { nullable: true, rules: [string, max(20)] },
        first_name: { nullable: true, rules: [string, max(191)] },
        last_name: {
            nullable: true,
            rules: [requiredIf(() => type === 'individual' && (!owner || 'last_name' in body)), string, max(191)],
            messages: { required: "Enter the owner's last name." },
        },
        organisation_name: {
            nullable: true,
            rules: [requiredIf(() => type === 'organisation' && (!owner || 'organisation_name' in body)), string, max(191)],
            messages: { required: 'Enter the organisation name.' },
        },
        email: { nullable: true, rules: [email, max(191)] },
        phone: { nullable: true, rules: [string, max(40)] },
        mobile: { nullable: true, rules: [string, max(40)] },
        correspondence_address: { nullable: true, rules: [string, max(191)] },
        correspondence_postcode: { nullable: true, rules: [string, max(12)] },
        notes: { nullable: true, rules: [string, max(5000)] },
        source_provider: { nullable: true, rules: [requiredWith('external_reference'), oneOf(keys(CRM_PROVIDERS))] },
        external_reference: { nullable: true, rules: [string, max(191)] },
    };
    const data = validate(body, schema);
    if (data.external_reference) {
        const provider = data.source_provider ?? owner?.source_provider ?? null;
        const clash = db().get('SELECT id FROM owners WHERE company_id = ? AND source_provider IS ? AND external_reference = ? AND id != ?', [
            company(req).id,
            provider,
            data.external_reference,
            owner?.id ?? 0,
        ]);
        if (clash)
            throw ValidationError.withMessages({ external_reference: 'Another owner already uses this external reference for the selected CRM.' });
    }
    return data;
}

/* ------------------------------------------------------------------ ownerships */

export function validateOwnership(req: Request, ownership: Row | null): Data & { property?: Row; owner?: Row } {
    const isUpdate = ownership !== null;
    const schema: Schema = {
        property_id: { rules: isUpdate ? [prohibited] : [required, string] },
        owner_id: { rules: isUpdate ? [prohibited] : [required, string] },
        is_vendor: { sometimes: true, rules: [boolean] },
        is_landlord: { sometimes: true, rules: [boolean] },
        is_primary_contact: { sometimes: true, rules: [boolean] },
        ownership_share: { nullable: true, rules: [numeric, between(0, 100)] },
        started_at: { nullable: true, rules: [date] },
        ended_at: {
            nullable: true,
            rules: [
                date,
                custom('after_or_equal', (v, f, d) =>
                    d.started_at && Date.parse(v) < Date.parse(d.started_at) ? `The ${f} field must be a date after or equal to started at.` : null,
                ),
            ],
        },
    };
    const errors: Record<string, string[]> = {};
    let data: Data = {};
    try {
        data = validate(req.body ?? {}, schema);
    } catch (error) {
        if (!(error instanceof ValidationError)) throw error;
        Object.assign(errors, error.errors);
    }
    const vendor = data.is_vendor ?? !!ownership?.is_vendor;
    const landlord = data.is_landlord ?? !!ownership?.is_landlord;
    if (!vendor && !landlord) errors.roles = ['Choose at least one role: vendor, landlord or both.'];

    const result: Data & { property?: Row; owner?: Row } = { ...data };
    if (!isUpdate) {
        const companyId = company(req).id;
        const property = data.property_id
            ? db().get('SELECT * FROM properties WHERE public_id = ? AND company_id = ?', [data.property_id, companyId])
            : undefined;
        const owner = data.owner_id ? db().get('SELECT * FROM owners WHERE public_id = ? AND company_id = ?', [data.owner_id, companyId]) : undefined;
        if (data.property_id && !property) errors.property_id = ['The selected property was not found.'];
        if (data.owner_id && !owner) errors.owner_id = ['The selected owner was not found.'];
        if (property && owner && db().get('SELECT id FROM ownerships WHERE property_id = ? AND owner_id = ?', [property.id, owner.id])) {
            errors.owner_id = ['This owner is already associated with the property.'];
        }
        result.property = property;
        result.owner = owner;
    }
    if (Object.keys(errors).length) throw new ValidationError(errors);
    return result;
}

/* ------------------------------------------------------------------ activity */

export function validateActivity(req: Request): Data {
    const tomorrow = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
    return validate(req.body ?? {}, {
        event_type: { rules: [required, oneOf(keys(ACTIVITY_TYPES))] },
        event_date: {
            nullable: true,
            rules: [
                date,
                custom('before_or_equal', (v, f) =>
                    String(v).slice(0, 10) > tomorrow ? `The ${f} field must be a date before or equal to ${tomorrow}.` : null,
                ),
            ],
        },
        description: { nullable: true, rules: [string, max(191)] },
        metadata: { nullable: true, rules: [array] },
    });
}

/* ------------------------------------------------------------------ companies */

export function validateCompany(req: Request, existing: Row | null): Data {
    const user = req.ctx.user;
    const data = validate(req.body ?? {}, {
        name: { sometimes: !!existing, rules: [required, string, max(191)] },
        contact_name: { nullable: true, rules: [string, max(191)] },
        email: { nullable: true, rules: [email, max(191)] },
        phone: { nullable: true, rules: [string, max(40)] },
        website: { nullable: true, rules: [url, max(191)] },
        address_line_1: { nullable: true, rules: [string, max(191)] },
        address_line_2: { nullable: true, rules: [string, max(191)] },
        town: { nullable: true, rules: [string, max(191)] },
        postcode: { nullable: true, rules: [string, max(12)] },
        // Only platform administrators can deactivate a company.
        is_active: { sometimes: true, rules: canManageCompanies(user) ? [boolean] : [prohibited] },
    });
    if (data.name && db().get('SELECT id FROM companies WHERE name = ? AND id != ?', [data.name, existing?.id ?? 0])) {
        throw ValidationError.withMessages({ name: 'The name has already been taken.' });
    }
    return data;
}

export function validateCompanyUser(req: Request): Data {
    const data = validate(req.body ?? {}, {
        name: { rules: [required, string, max(191)] },
        email: { rules: [required, email, max(191)] },
        role: { rules: [required, oneOf(keys(USER_ROLES))] },
        password: { rules: [required, string, minLength(8)] },
    });
    if (db().get('SELECT id FROM users WHERE email = ?', [String(data.email).toLowerCase()])) {
        throw ValidationError.withMessages({ email: 'The email has already been taken.' });
    }
    return data;
}

/* ------------------------------------------------------------------ CRM connections */

/** Validate a connection form; returns the values to store, with credentials merged with existing ones on update. */
export function validateConnection(req: Request, connection: Row | null) {
    const body = req.body ?? {};
    const providerValue = body.provider ?? connection?.provider;
    const provider = providerValue && providerValue in CRM_PROVIDERS ? (providerValue as CrmProvider) : null;
    const providerChanged = !!connection && provider !== connection.provider;
    const keepExisting = !!connection && !providerChanged;
    const schema: Schema = {
        provider: { sometimes: !!connection, rules: [required, oneOf(keys(CRM_PROVIDERS))] },
        name: { sometimes: !!connection, rules: [required, string, max(191)] },
        base_url: { nullable: true, rules: [url, max(255)] },
        account_reference: { nullable: true, rules: [string, max(191)] },
        credentials: { sometimes: keepExisting, rules: [required, array] },
        activate: { sometimes: true, rules: [boolean] },
    };
    const fields = provider ? adapterFor(provider).credentialFields : [];
    for (const field of fields) {
        schema[`credentials.${field.key}`] = keepExisting
            ? { nullable: true, label: field.label.toLowerCase(), rules: [string, max(255)] }
            : { label: field.label.toLowerCase(), rules: [required, string, max(255)] };
    }
    const data = validate(body, schema);
    const allowed = fields.map((f) => f.key);
    const submitted = Object.fromEntries(
        Object.entries((data.credentials ?? {}) as Record<string, string>).filter(([k, v]) => allowed.includes(k) && v),
    );
    const existing = connection && connection.provider === provider ? connectionCredentials(connection) : {};
    const credentials = Object.fromEntries(Object.entries({ ...existing, ...submitted }).filter(([k]) => allowed.includes(k)));
    const values: Record<string, string | null> = {};
    for (const key of ['provider', 'name', 'base_url', 'account_reference']) if (key in data) values[key] = data[key];
    return { values, credentials, activate: data.activate as boolean | undefined, provider: provider! };
}

/* ------------------------------------------------------------------ imports */

export function validateImport(req: Request, file: { originalname: string; size: number; buffer: Buffer } | undefined, maxKb: number) {
    const errors: Record<string, string[]> = {};
    const body = req.body ?? {};
    if (!body.provider) errors.provider = ['The provider field is required.'];
    else if (!(body.provider in CRM_PROVIDERS)) errors.provider = ['The selected provider is invalid.'];
    if (body.source_type && !['csv', 'json'].includes(body.source_type)) errors.source_type = ['The selected source type is invalid.'];
    if (!file) {
        errors.file = ['The file field is required.'];
    } else if (!/\.(csv|json|txt)$/i.test(file.originalname)) {
        errors.file = ['Upload a .csv or .json file.'];
    } else if (file.size > maxKb * 1024) {
        errors.file = [`The file may not be larger than ${maxKb} kilobytes.`];
    } else if (file.buffer.subarray(0, 4096).includes(0)) {
        errors.file = ['The file must be a CSV or JSON text file.'];
    }
    if (Object.keys(errors).length) throw new ValidationError(errors);
    return { provider: body.provider as CrmProvider, sourceType: (body.source_type || null) as 'csv' | 'json' | null };
}
