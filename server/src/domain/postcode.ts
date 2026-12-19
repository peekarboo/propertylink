/** Helpers for UK postcodes. Formatting only; no validation against real data. */
export const POSTCODE_PATTERN = /^[A-Z]{1,2}[0-9][A-Z0-9]?\s?[0-9][A-Z]{2}$/i;

/** "ls1 4ab" / "LS14AB" -> "LS14AB" */
export function normalisePostcode(postcode: string | null | undefined): string | null {
    const value = String(postcode ?? '')
        .replace(/\s+/g, '')
        .toUpperCase();
    return value === '' ? null : value;
}

/** "ls14ab" -> "LS1 4AB" (the inward code is always the final three characters). */
export function formatPostcode(postcode: string | null | undefined): string | null {
    const value = normalisePostcode(postcode);
    if (value === null || value.length < 5) return value;
    return `${value.slice(0, -3)} ${value.slice(-3)}`;
}

export function isValidPostcode(postcode: string | null | undefined): boolean {
    return POSTCODE_PATTERN.test(String(postcode ?? '').trim());
}
