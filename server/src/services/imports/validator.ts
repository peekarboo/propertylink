import type { CrmAdapter, PropertyRecord } from '../../crm/types.js';
import { CRM_PROVIDERS } from '../../domain/enums.js';
import { POSTCODE_PATTERN } from '../../domain/postcode.js';
import { isEmail } from '../../http/validation.js';

/** Validate a mapped record against the platform's rules before anything is written. Returns messages; empty when valid. */
export function validateRecord(record: PropertyRecord, adapter: CrmAdapter): string[] {
    const errors: string[] = [];
    const a = record.address;
    const reference = record.externalReference;

    if (!reference) {
        errors.push('The external property reference is missing.');
    } else if (reference.length > 191 || !adapter.propertyReferencePattern.test(reference)) {
        errors.push(
            `The external reference "${reference}" does not match the ${CRM_PROVIDERS[adapter.provider]} format (e.g. ${adapter.exampleReference}).`,
        );
    }
    if (!record.status) errors.push('The status field is required.');
    if (!a.postcode) errors.push('The postcode is missing.');
    else if (!POSTCODE_PATTERN.test(a.postcode)) errors.push(`The postcode "${a.postcode}" is not a valid UK postcode.`);
    const premise = a.building_number ?? a.building_name ?? a.street ?? a.address_line_1;
    if (!premise) errors.push('The address has no building number, building name or street.');
    else if (premise.length > 191) errors.push('The premise field must not be greater than 191 characters.');
    if (!a.town) errors.push('The address town is missing.');
    else if (a.town.length > 191) errors.push('The town field must not be greater than 191 characters.');
    if (a.uprn !== null && !/^\d{1,12}$/.test(a.uprn)) errors.push('The uprn field format is invalid.');

    const range = (value: number | null, field: string, min: number, max: number) => {
        if (value !== null && (value < min || value > max)) errors.push(`The ${field} field must be between ${min} and ${max}.`);
    };
    range(record.bedrooms, 'bedrooms', 0, 30);
    range(record.bathrooms, 'bathrooms', 0, 20);
    range(record.askingPrice, 'asking price', 1, 100_000_000);
    range(record.rentalPrice, 'rental price', 1, 1_000_000);

    const seen = new Set<string>();
    for (const owner of record.owners) {
        if (!owner.externalReference) errors.push('An owner is missing their external reference.');
        else if (seen.has(owner.externalReference)) errors.push('The same owner appears more than once.');
        else seen.add(owner.externalReference);
        if (!(owner.lastName ?? owner.organisationName ?? owner.firstName)) errors.push('An owner has no name.');
        if (owner.email !== null && !isEmail(owner.email)) errors.push(`Owner email "${owner.email}" is not a valid email address.`);
        if (!owner.isVendor && !owner.isLandlord) errors.push('An owner has neither a vendor nor a landlord role.');
    }
    return errors;
}
