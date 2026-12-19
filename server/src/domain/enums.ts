/**
 * The platform's own vocabularies. Each is a value → label map; CRM adapters map
 * their providers' conventions onto these values.
 */
export type Option = { value: string; label: string };

function options<T extends Record<string, string>>(labels: T): Option[] {
    return Object.entries(labels).map(([value, label]) => ({ value, label }));
}

export const CRM_PROVIDERS = {
    estateconnect: 'EstateConnect',
    propertyflow: 'PropertyFlow',
    realtybase: 'RealtyBase',
} as const;
export type CrmProvider = keyof typeof CRM_PROVIDERS;
export const isProvider = (value: unknown): value is CrmProvider => typeof value === 'string' && value in CRM_PROVIDERS;
export const providerLabel = (value: string | null | undefined): string | null => (value && isProvider(value) ? CRM_PROVIDERS[value] : null);

export const PROPERTY_STATUSES = {
    valuation: 'Valuation',
    for_sale: 'For sale',
    under_offer: 'Under offer',
    sold_stc: 'Sold STC',
    sold: 'Sold',
    to_let: 'To let',
    let_agreed: 'Let agreed',
    let: 'Let',
    withdrawn: 'Withdrawn',
} as const;
export type PropertyStatus = keyof typeof PROPERTY_STATUSES;
export const SALES_STATUSES: PropertyStatus[] = ['for_sale', 'under_offer', 'sold_stc', 'sold'];
export const LETTINGS_STATUSES: PropertyStatus[] = ['to_let', 'let_agreed', 'let'];
export const isSales = (status: PropertyStatus | null | undefined) => !!status && SALES_STATUSES.includes(status);
export const isLettings = (status: PropertyStatus | null | undefined) => !!status && LETTINGS_STATUSES.includes(status);

export const PROPERTY_TYPES = {
    detached: 'Detached house',
    semi_detached: 'Semi-detached house',
    terraced: 'Terraced house',
    end_of_terrace: 'End of terrace house',
    bungalow: 'Bungalow',
    cottage: 'Cottage',
    flat: 'Flat',
    maisonette: 'Maisonette',
    studio: 'Studio',
    other: 'Other',
} as const;
export type PropertyType = keyof typeof PROPERTY_TYPES;
export const FLAT_TYPES: PropertyType[] = ['flat', 'maisonette', 'studio'];
export const isFlat = (type: PropertyType | null | undefined) => !!type && FLAT_TYPES.includes(type);

export const TENURES = {
    freehold: 'Freehold',
    leasehold: 'Leasehold',
    share_of_freehold: 'Share of freehold',
    commonhold: 'Commonhold',
} as const;
export type Tenure = keyof typeof TENURES;

export const RENT_FREQUENCIES = {
    pcm: 'Per calendar month',
    pw: 'Per week',
} as const;
export type RentFrequency = keyof typeof RENT_FREQUENCIES;

export const OWNER_TYPES = {
    individual: 'Individual',
    organisation: 'Organisation',
} as const;
export type OwnerType = keyof typeof OWNER_TYPES;

export const ACTIVITY_TYPES = {
    property_created: 'Property created',
    listed_for_sale: 'Listed for sale',
    listed_for_rent: 'Listed for rent',
    asking_price_changed: 'Asking price changed',
    status_changed: 'Status changed',
    vendor_associated: 'Vendor associated',
    landlord_associated: 'Landlord associated',
    property_sold: 'Property sold',
    property_let: 'Property let',
    property_withdrawn: 'Property withdrawn',
} as const;
export type ActivityType = keyof typeof ACTIVITY_TYPES;

export const IMPORT_STATUSES = {
    pending: 'Pending',
    processing: 'Processing',
    completed: 'Completed',
    completed_with_errors: 'Completed with errors',
    failed: 'Failed',
} as const;
export type ImportStatus = keyof typeof IMPORT_STATUSES;
export const isFinished = (status: ImportStatus) => ['completed', 'completed_with_errors', 'failed'].includes(status);

export const IMPORT_SOURCE_TYPES = {
    csv: 'CSV file',
    json: 'JSON file',
    api: 'CRM API',
} as const;
export type ImportSourceType = keyof typeof IMPORT_SOURCE_TYPES;

export const USER_ROLES = {
    admin: 'Company admin',
    member: 'Member',
} as const;
export type UserRole = keyof typeof USER_ROLES;

/** Select options for the UI, generated from the vocabularies so they always match validation. */
export function allOptions() {
    return {
        statuses: options(PROPERTY_STATUSES),
        property_types: options(PROPERTY_TYPES),
        tenures: options(TENURES),
        rent_frequencies: options(RENT_FREQUENCIES),
        providers: options(CRM_PROVIDERS),
        owner_types: options(OWNER_TYPES),
        activity_types: options(ACTIVITY_TYPES),
        import_statuses: options(IMPORT_STATUSES),
        import_source_types: options(IMPORT_SOURCE_TYPES),
    };
}

/** The milestone activity (if any) implied by a property entering a status. */
export function milestoneFor(status: PropertyStatus): ActivityType | null {
    switch (status) {
        case 'for_sale':
            return 'listed_for_sale';
        case 'to_let':
            return 'listed_for_rent';
        case 'sold':
            return 'property_sold';
        case 'let':
            return 'property_let';
        case 'withdrawn':
            return 'property_withdrawn';
        default:
            return null;
    }
}
