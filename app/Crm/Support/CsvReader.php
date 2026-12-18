<?php

namespace App\Crm\Support;

use App\Crm\Exceptions\UnreadableFileException;

class CsvReader
{
    /**
     * Yield each data row as an associative array keyed by the header row.
     * Keys are the 1-based line numbers in the file (header is line 1).
     *
     * @param  list<string>  $required  Columns that must be present in the header row.
     * @return \Generator<int, array<string, string|null>>
     */
    public static function rows(string $path, array $required = []): \Generator
    {
        $handle = @fopen($path, 'rb');

        if ($handle === false) {
            throw new UnreadableFileException('The CSV file could not be opened.');
        }

        try {
            $headers = fgetcsv($handle, escape: '');

            if ($headers === false || $headers === [null]) {
                throw new UnreadableFileException('The CSV file is empty or has no header row.');
            }

            $headers[0] = preg_replace('/^\xEF\xBB\xBF/', '', (string) $headers[0]);
            $headers = array_map(fn ($h) => trim((string) $h), $headers);

            if ($missing = array_values(array_diff($required, $headers))) {
                throw new UnreadableFileException(sprintf(
                    'The CSV file is missing the required column%s: %s. Check that the file is an export in the selected CRM\'s format.',
                    count($missing) === 1 ? '' : 's',
                    implode(', ', $missing),
                ));
            }

            $line = 1;

            while (($values = fgetcsv($handle, escape: '')) !== false) {
                $line++;

                if ($values === [null] || $values === ['']) {
                    continue;
                }

                $values = array_pad(array_slice($values, 0, count($headers)), count($headers), null);

                yield $line => array_combine($headers, array_map(
                    fn ($v) => $v === null ? null : (trim($v) === '' ? null : trim($v)),
                    $values,
                ));
            }
        } finally {
            fclose($handle);
        }
    }

    /**
     * @param  list<array<string, scalar|null>>  $rows
     */
    public static function write(string $path, array $rows): void
    {
        $handle = fopen($path, 'wb');
        $headers = array_keys($rows[0] ?? []);

        fputcsv($handle, $headers, escape: '');

        foreach ($rows as $row) {
            fputcsv($handle, array_map(fn ($h) => $row[$h] ?? null, $headers), escape: '');
        }

        fclose($handle);
    }
}
