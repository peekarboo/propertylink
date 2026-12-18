const gbp = new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP', maximumFractionDigits: 0 });
const integer = new Intl.NumberFormat('en-GB');
const dateFormat = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
const dateTimeFormat = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });

export function money(value: number | null | undefined): string {
    return value === null || value === undefined ? '—' : gbp.format(value);
}

export function rent(value: number | null | undefined, frequency: string | null | undefined): string {
    if (value === null || value === undefined) return '—';
    return `${gbp.format(value)} ${frequency === 'pw' ? 'pw' : 'pcm'}`;
}

/** The price that matters for a listing: rent for lettings, asking price otherwise. */
export function listingPrice(p: { asking_price: number | null; rental_price: number | null; rent_frequency: string | null }): string {
    if (p.rental_price !== null && p.asking_price === null) return rent(p.rental_price, p.rent_frequency);
    return money(p.asking_price);
}

export function number(value: number | null | undefined): string {
    return value === null || value === undefined ? '—' : integer.format(value);
}

export function date(value: string | null | undefined): string {
    return value ? dateFormat.format(new Date(value)) : '—';
}

export function dateTime(value: string | null | undefined): string {
    return value ? dateTimeFormat.format(new Date(value)) : '—';
}

export function fileSize(bytes: number): string {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
    return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export function label(value: string | null | undefined): string {
    if (!value) return '—';
    return value.replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase());
}
