/**
 * A small seeded pseudo-random generator (mulberry32), so the same seed always
 * produces the same synthetic data.
 */
export class Random {
    private state: number;

    constructor(seed: number) {
        this.state = seed >>> 0 || 1;
    }

    next(): number {
        let t = (this.state = (this.state + 0x6d2b79f5) >>> 0);
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    }

    /** Integer between min and max inclusive. */
    int(min: number, max: number): number {
        return min + Math.floor(this.next() * (max - min + 1));
    }

    float(min: number, max: number, decimals = 2): number {
        return Number((min + this.next() * (max - min)).toFixed(decimals));
    }

    /** True with the given percentage chance. */
    chance(percent = 50): boolean {
        return this.next() * 100 < percent;
    }

    pick<T>(items: readonly T[]): T {
        return items[Math.floor(this.next() * items.length)];
    }

    letter(): string {
        return String.fromCharCode(97 + this.int(0, 25));
    }

    /** A timestamp between two dates, to the second. */
    dateBetween(from: Date, to: Date): Date {
        const start = from.getTime();
        const end = Math.max(start, to.getTime());
        return new Date(Math.floor((start + this.next() * (end - start)) / 1000) * 1000);
    }
}
