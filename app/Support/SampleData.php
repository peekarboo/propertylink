<?php

namespace App\Support;

/**
 * The downloadable synthetic sample datasets in database/sample-data.
 */
class SampleData
{
    public static function directory(): string
    {
        return database_path('sample-data');
    }

    /** @return list<array{file: string, provider: string, format: string, records: int|null, description: string, size: int}> */
    public static function catalogue(): array
    {
        $manifest = static::directory().'/manifest.json';

        if (! is_file($manifest)) {
            return [];
        }

        $entries = json_decode((string) file_get_contents($manifest), true)['files'] ?? [];

        return array_values(array_filter(array_map(function ($entry) {
            $path = static::path($entry['file']);

            return $path ? $entry + ['size' => filesize($path)] : null;
        }, $entries)));
    }

    /** Resolve a catalogue file safely; null if it does not exist or escapes the directory. */
    public static function path(string $file): ?string
    {
        if (! preg_match('#^[a-z0-9-]+/[a-z0-9-]+\.(csv|json)$#', $file)) {
            return null;
        }

        $path = realpath(static::directory().'/'.$file);
        $root = realpath(static::directory());

        return $path && $root && str_starts_with($path, $root.DIRECTORY_SEPARATOR) && is_file($path) ? $path : null;
    }
}
