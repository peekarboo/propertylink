import { createCipheriv, createDecipheriv, createHash, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { config } from '../config.js';

const SCRYPT = { N: 16384, r: 8, p: 1, keylen: 64 };

/** Hash a password with scrypt: "scrypt$N$r$p$salt$hash". */
export function hashPassword(password: string): string {
    const salt = randomBytes(16);
    const hash = scryptSync(password, salt, SCRYPT.keylen, { N: SCRYPT.N, r: SCRYPT.r, p: SCRYPT.p });
    return ['scrypt', SCRYPT.N, SCRYPT.r, SCRYPT.p, salt.toString('base64'), hash.toString('base64')].join('$');
}

export function verifyPassword(password: string, stored: string): boolean {
    const [scheme, N, r, p, salt, hash] = stored.split('$');
    if (scheme !== 'scrypt' || !salt || !hash) return false;
    const expected = Buffer.from(hash, 'base64');
    const actual = scryptSync(password, Buffer.from(salt, 'base64'), expected.length, { N: +N, r: +r, p: +p });
    return timingSafeEqual(expected, actual);
}

export function sha256(value: string): string {
    return createHash('sha256').update(value).digest('hex');
}

export function randomToken(bytes = 32): string {
    return randomBytes(bytes).toString('base64url');
}

/** APP_KEY is "base64:<32 random bytes>"; generate one for a new .env. */
export function generateAppKey(): string {
    return `base64:${randomBytes(32).toString('base64')}`;
}

function key(): Buffer {
    if (!config.key) throw new Error('APP_KEY is not set. Run "npm run setup" or add APP_KEY to .env.');
    const raw = config.key.startsWith('base64:') ? Buffer.from(config.key.slice(7), 'base64') : Buffer.from(config.key);
    return raw.length === 32 ? raw : createHash('sha256').update(raw).digest();
}

/** Encrypt a JSON value with AES-256-GCM (used for CRM credentials at rest). */
export function encrypt(value: unknown): string {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', key(), iv);
    const data = Buffer.concat([cipher.update(JSON.stringify(value), 'utf8'), cipher.final()]);
    return ['v1', iv.toString('base64'), cipher.getAuthTag().toString('base64'), data.toString('base64')].join(':');
}

export function decrypt<T = unknown>(payload: string | null): T | null {
    if (!payload) return null;
    const [version, iv, tag, data] = payload.split(':');
    if (version !== 'v1') throw new Error('Unsupported encrypted payload.');
    const decipher = createDecipheriv('aes-256-gcm', key(), Buffer.from(iv, 'base64'));
    decipher.setAuthTag(Buffer.from(tag, 'base64'));
    const text = Buffer.concat([decipher.update(Buffer.from(data, 'base64')), decipher.final()]).toString('utf8');
    return JSON.parse(text) as T;
}
