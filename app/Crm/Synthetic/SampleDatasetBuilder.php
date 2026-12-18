<?php

namespace App\Crm\Synthetic;

use App\Crm\CrmRegistry;
use App\Crm\Data\PropertyRecord;
use App\Crm\Support\CsvReader;
use App\Enums\CrmProvider;
use App\Enums\PropertyStatus;
use Illuminate\Support\Facades\File;

/**
 * Writes the downloadable synthetic sample datasets (database/sample-data).
 *
 * For each provider: a JSON export, a CSV export and an "update" export that
 * changes some records and adds new ones. Each export contains a few deliberately
 * invalid records so rejection handling can be seen. The overlap/ folder holds the
 * same physical properties as exported by all three providers.
 */
class SampleDatasetBuilder
{
    public const RECORDS_PER_FILE = 150;

    public const OVERLAP_RECORDS = 40;

    private const FILE_NAMES = [
        'estateconnect' => 'properties',
        'propertyflow' => 'listings',
        'realtybase' => 'properties',
    ];

    public function __construct(private CrmRegistry $registry) {}

    /** @return list<array<string, mixed>> manifest entries */
    public function build(string $directory): array
    {
        File::ensureDirectoryExists($directory);
        $manifest = [];

        foreach (CrmProvider::cases() as $index => $provider) {
            $formatter = $this->registry->formatter($provider);
            $name = self::FILE_NAMES[$provider->value];
            $dir = $directory.'/'.$provider->value;
            File::ensureDirectoryExists($dir);

            // Sequence ranges well away from the seeded portfolios so sample imports add new records.
            $records = (new PortfolioGenerator(700 + $index))->generate(self::RECORDS_PER_FILE, $formatter, 8001, 30001);
            $invalid = $this->invalidRecords($records, $formatter);

            $json = $formatter->toJsonDocument([...$records, ...$invalid]);
            $this->breakStatus($provider, $json);
            $this->writeJson("{$dir}/{$name}.json", $json);
            $manifest[] = $this->entry("{$provider->value}/{$name}.json", $provider, 'json', count($records) + count($invalid) + 1, count($invalid) + 1,
                sprintf('%s JSON export: %d valid records, %d invalid records (missing postcode, bad reference, too many bedrooms, invalid owner email, unknown status).', $provider->label(), count($records), count($invalid) + 1));

            CsvReader::write("{$dir}/{$name}.csv", $formatter->toCsvRows([...$records, ...$invalid]));
            $manifest[] = $this->entry("{$provider->value}/{$name}.csv", $provider, 'csv', count($records) + count($invalid), count($invalid),
                sprintf('%s CSV export of the same records, in its flat CSV layout. Importing after the JSON file shows them as unchanged.', $provider->label()));

            $updated = $this->updates($records, $formatter, (new PortfolioGenerator(800 + $index))->generate(10, $formatter, 8001 + self::RECORDS_PER_FILE + 50, 31001));
            $this->writeJson("{$dir}/{$name}-update.json", $formatter->toJsonDocument($updated));
            $manifest[] = $this->entry("{$provider->value}/{$name}-update.json", $provider, 'json', count($updated), 0,
                sprintf('%s follow-up export: 25 existing records with price or status changes plus 10 new records. Import after %s.json.', $provider->label(), $name));
        }

        $overlap = (new PortfolioGenerator(950))->overlapping(self::OVERLAP_RECORDS, array_combine(
            array_map(fn ($p) => $p->value, CrmProvider::cases()),
            array_map(fn ($p) => $this->registry->formatter($p), CrmProvider::cases()),
        ));

        File::ensureDirectoryExists($directory.'/overlap');

        foreach ($overlap as $provider => $records) {
            $formatter = $this->registry->formatter($provider);
            $this->writeJson("{$directory}/overlap/{$provider}.json", $formatter->toJsonDocument($records));
            $manifest[] = $this->entry("overlap/{$provider}.json", CrmProvider::from($provider), 'json', count($records), 0,
                sprintf('The same %d physical properties as held in %s, with its own identifiers and address format. Matching across providers is a future extension.', count($records), CrmProvider::from($provider)->label()));
        }

        $this->writeJson($directory.'/manifest.json', [
            'description' => 'Synthetic PropertyLink sample datasets. All names, contact details, UPRNs and identifiers are fictional.',
            'files' => $manifest,
        ]);

        return $manifest;
    }

    /** @param  list<PropertyRecord>  $records */
    private function invalidRecords(array $records, $formatter): array
    {
        $pick = fn (int $i) => unserialize(serialize($records[$i]));
        $invalid = [];

        $missingPostcode = $pick(3);
        $missingPostcode->externalReference = $formatter->propertyReference(9901);
        $missingPostcode->address->postcode = null;
        $invalid[] = $missingPostcode;

        $badReference = $pick(5);
        $badReference->externalReference = 'LEGACY/0042';
        $invalid[] = $badReference;

        $tooManyBedrooms = $pick(7);
        $tooManyBedrooms->externalReference = $formatter->propertyReference(9903);
        $tooManyBedrooms->bedrooms = 45;
        $invalid[] = $tooManyBedrooms;

        $badEmail = $pick(11);
        $badEmail->externalReference = $formatter->propertyReference(9904);

        if ($badEmail->owners) {
            $badEmail->owners[0]->email = 'not-an-email';
            $invalid[] = $badEmail;
        }

        return $invalid;
    }

    /** Append one record with a status value the provider does not define. */
    private function breakStatus(CrmProvider $provider, array &$document): void
    {
        $collection = match ($provider) {
            CrmProvider::EstateConnect => 'properties',
            CrmProvider::PropertyFlow => 'data',
            CrmProvider::RealtyBase => 'value',
        };

        $record = $document[$collection][0];
        $formatter = $this->registry->formatter($provider);

        match ($provider) {
            CrmProvider::EstateConnect => [$record['propertyId'], $record['marketing']['status']] = [$formatter->propertyReference(9905), 'Archived'],
            CrmProvider::PropertyFlow => [$record['listing_id'], $record['status']] = [(int) $formatter->propertyReference(9905), 'ARCHIVED'],
            CrmProvider::RealtyBase => [$record['PropertyGuid'], $record['StatusCode']] = ['{'.$formatter->propertyReference(9905).'}', 99],
        };

        $document[$collection][] = $record;
    }

    /**
     * @param  list<PropertyRecord>  $records
     * @param  list<PropertyRecord>  $new
     * @return list<PropertyRecord>
     */
    private function updates(array $records, $formatter, array $new): array
    {
        $changed = [];

        foreach (array_slice($records, 0, 25) as $i => $original) {
            $record = unserialize(serialize($original));
            $record->updatedAt = $record->updatedAt?->addDays(14);

            if ($record->askingPrice && $i % 2 === 0) {
                $record->askingPrice = (int) (round($record->askingPrice * 0.96 / 5000) * 5000);
            } elseif ($record->status === PropertyStatus::ForSale) {
                $record->status = PropertyStatus::UnderOffer;
            } elseif ($record->status === PropertyStatus::ToLet) {
                $record->status = PropertyStatus::LetAgreed;
            } elseif ($record->rentalPrice) {
                $record->rentalPrice += 50;
            } else {
                $record->status = PropertyStatus::Withdrawn;
            }

            $changed[] = $record;
        }

        return [...$changed, ...$new];
    }

    private function entry(string $file, CrmProvider $provider, string $format, int $records, int $invalid, string $description): array
    {
        return [
            'file' => $file,
            'provider' => $provider->value,
            'format' => $format,
            'records' => $records,
            'invalid_records' => $invalid,
            'description' => $description,
        ];
    }

    private function writeJson(string $path, array $data): void
    {
        File::put($path, json_encode($data, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE)."\n");
    }
}
