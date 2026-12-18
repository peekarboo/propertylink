<?php

namespace App\Support;

/**
 * Helpers for UK postcodes. Formatting only; no validation against real data.
 */
class Postcode
{
    public const PATTERN = '/^[A-Z]{1,2}[0-9][A-Z0-9]?\s?[0-9][A-Z]{2}$/i';

    /** "ls1 4ab" / "LS14AB" -> "LS14AB" */
    public static function normalise(?string $postcode): ?string
    {
        $value = strtoupper(preg_replace('/\s+/', '', (string) $postcode));

        return $value === '' ? null : $value;
    }

    /** "ls14ab" -> "LS1 4AB" (inward code always the final three characters). */
    public static function format(?string $postcode): ?string
    {
        $value = static::normalise($postcode);

        if ($value === null || strlen($value) < 5) {
            return $value;
        }

        return substr($value, 0, -3).' '.substr($value, -3);
    }

    public static function isValid(?string $postcode): bool
    {
        return (bool) preg_match(self::PATTERN, trim((string) $postcode));
    }

    /** Extract a postcode from the end of free text, e.g. "12 High St, Leeds LS1 4AB". */
    public static function extract(string $text): ?string
    {
        if (preg_match('/([A-Z]{1,2}[0-9][A-Z0-9]?\s?[0-9][A-Z]{2})\s*$/i', trim($text), $m)) {
            return static::format($m[1]);
        }

        return null;
    }
}
