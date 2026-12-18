<?php

namespace App\Crm\Support;

use Carbon\CarbonImmutable;

/**
 * Small, forgiving converters for loosely typed CRM values.
 */
class Values
{
    public static function string(mixed $value): ?string
    {
        if ($value === null || is_array($value)) {
            return null;
        }

        $value = trim((string) $value);

        return $value === '' ? null : $value;
    }

    public static function int(mixed $value): ?int
    {
        $value = static::string($value);

        if ($value === null) {
            return null;
        }

        $clean = preg_replace('/[^0-9.\-]/', '', $value);

        return is_numeric($clean) ? (int) round((float) $clean) : null;
    }

    /** "£325,000.00" -> 325000 */
    public static function money(mixed $value): ?int
    {
        return static::int($value);
    }

    /** Booleans as CRMs write them: true/false, 1/0, yes/no and Y/N. */
    public static function bool(mixed $value): bool
    {
        if (is_string($value) && in_array(strtoupper(trim($value)), ['Y', 'N'], true)) {
            return strtoupper(trim($value)) === 'Y';
        }

        return filter_var($value, FILTER_VALIDATE_BOOLEAN);
    }

    public static function date(mixed $value, ?string $format = null): ?CarbonImmutable
    {
        $value = static::string($value);

        if ($value === null) {
            return null;
        }

        try {
            if ($format) {
                $date = CarbonImmutable::createFromFormat($format, $value);

                return $date === false ? null : ($format === 'd/m/Y' || $format === 'Y-m-d' ? $date->startOfDay() : $date);
            }

            return CarbonImmutable::parse($value);
        } catch (\Throwable) {
            return null;
        }
    }

    /** @param  list<string>  $titles */
    public static function splitName(?string $fullName, array $titles = ['Mr', 'Mrs', 'Ms', 'Miss', 'Dr', 'Prof', 'Mx', 'Sir', 'Lady', 'Rev']): array
    {
        $parts = preg_split('/\s+/', trim((string) $fullName)) ?: [];
        $parts = array_values(array_filter($parts, fn ($p) => $p !== ''));
        $title = null;

        if ($parts && in_array(rtrim(ucfirst(strtolower($parts[0])), '.'), $titles, true)) {
            $title = rtrim(ucfirst(strtolower(array_shift($parts))), '.');
        }

        $last = count($parts) > 1 ? array_pop($parts) : null;
        $first = $parts ? implode(' ', $parts) : null;

        if ($first !== null && $last === null) {
            [$first, $last] = [null, $first];
        }

        return ['title' => $title, 'first_name' => $first, 'last_name' => $last];
    }
}
