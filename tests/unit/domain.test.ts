import { describe, expect, test } from 'vitest';
import { parseCsv } from '../../server/src/crm/files.js';
import { normaliseGuid } from '../../server/src/crm/providers/realtybase.js';
import { decrypt, encrypt, hashPassword, verifyPassword } from '../../server/src/domain/crypto.js';
import { crc32, isUlid, slugify, ulid, uuid5 } from '../../server/src/domain/ids.js';
import { formatPostcode, isValidPostcode, normalisePostcode } from '../../server/src/domain/postcode.js';
import { bool, date, int, splitName, str } from '../../server/src/domain/values.js';
import { between, email, integer, required, string, validate, ValidationError } from '../../server/src/http/validation.js';
import { matchKeyFor } from '../../server/src/services/addresses.js';

describe('postcodes', () => {
    test('are normalised, formatted and validated', () => {
        expect(normalisePostcode(' yo1 7ab ')).toBe('YO17AB');
        expect(formatPostcode('yo17ab')).toBe('YO1 7AB');
        expect(formatPostcode('sw1a1aa')).toBe('SW1A 1AA');
        expect(isValidPostcode('LS1 4AB')).toBe(true);
        expect(isValidPostcode('not a postcode')).toBe(false);
    });
});

describe('values', () => {
    test('are coerced from CRM data', () => {
        expect(str('  x ')).toBe('x');
        expect(str('')).toBeNull();
        expect(int('3')).toBe(3);
        expect(int('three')).toBeNull();
        expect(bool('Y')).toBe(true);
        expect(bool('N')).toBe(false);
        expect(bool('true')).toBe(true);
        expect(date('25/12/2025', 'd/m/Y')?.toISOString()).toBe('2025-12-25T00:00:00.000Z');
        expect(date('2025-02-30', 'Y-m-d')).toBeNull();
        expect(splitName('Dr Ana Okafor')).toEqual({ title: 'Dr', first_name: 'Ana', last_name: 'Okafor' });
    });
});

describe('ids and crypto', () => {
    test('ULIDs are valid and sortable by time', () => {
        const a = ulid(1_700_000_000_000);
        const b = ulid(1_700_000_000_001);
        expect(isUlid(a)).toBe(true);
        expect(a < b).toBe(true);
    });

    test('helpers are deterministic', () => {
        expect(crc32('hello')).toBe(907060870);
        expect(uuid5('https://example.com/a')).toBe(uuid5('https://example.com/a'));
        expect(slugify('Harbour & Vale Lettings')).toBe('harbour-and-vale-lettings');
    });

    test('passwords are hashed and verified', () => {
        const hash = hashPassword('correct horse');
        expect(hash).not.toContain('correct horse');
        expect(verifyPassword('correct horse', hash)).toBe(true);
        expect(verifyPassword('wrong', hash)).toBe(false);
    });

    test('secrets round-trip through encryption', () => {
        const payload = encrypt({ api_key: 'secret-value' });
        expect(payload).not.toContain('secret-value');
        expect(decrypt(payload)).toEqual({ api_key: 'secret-value' });
        expect(() => decrypt(payload.slice(0, -4) + 'AAAA')).toThrow();
    });
});

describe('CSV parsing', () => {
    test('handles quotes, embedded commas, newlines and CRLF', () => {
        expect(parseCsv('a,b,c\r\n1,"two, 2","line\nbreak"\r\n"say ""hi""",,x\n')).toEqual([
            ['a', 'b', 'c'],
            ['1', 'two, 2', 'line\nbreak'],
            ['say "hi"', '', 'x'],
        ]);
    });
});

describe('address matching', () => {
    test('the match key ignores formatting differences', () => {
        expect(matchKeyFor({ flat_number: 'Flat 2', building_number: '10', postcode: 'ls1 4ab' })).toBe(
            matchKeyFor({ flat_number: '2', building_number: '10', postcode: 'LS14AB' }),
        );
        expect(matchKeyFor({ building_number: '10', postcode: 'LS1 4AB' })).not.toBe(matchKeyFor({ building_number: '12', postcode: 'LS1 4AB' }));
        expect(matchKeyFor({ building_number: '10' })).toBeNull();
    });

    test('RealtyBase GUIDs are normalised (braces removed, upper case)', () => {
        expect(normaliseGuid('{A1B2C3D4-0000-0000-0000-000000000001}')).toBe('A1B2C3D4-0000-0000-0000-000000000001');
    });
});

describe('validator', () => {
    const schema = {
        name: { rules: [required, string] },
        email: { nullable: true, rules: [email] },
        'address.bedrooms': { nullable: true, label: 'bedrooms', rules: [integer, between(0, 30)] },
    };

    test('returns normalised, declared fields only', () => {
        expect(validate({ name: ' Ana ', email: '', address: { bedrooms: '3' }, extra: 'dropped' }, schema)).toEqual({
            name: 'Ana',
            email: null,
            address: { bedrooms: 3 },
        });
    });

    test('reports the first failing rule per field with dotted keys', () => {
        try {
            validate({ email: 'nope', address: { bedrooms: 99 } }, schema);
            expect.unreachable();
        } catch (error) {
            expect(error).toBeInstanceOf(ValidationError);
            expect((error as ValidationError).errors).toEqual({
                name: ['The name field is required.'],
                email: ['The email field must be a valid email address.'],
                'address.bedrooms': ['The bedrooms field must be between 0 and 30.'],
            });
        }
    });
});
