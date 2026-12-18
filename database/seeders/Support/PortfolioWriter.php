<?php

namespace Database\Seeders\Support;

use App\Crm\Contracts\CrmSampleFormatter;
use App\Crm\Data\OwnerRecord;
use App\Crm\Data\PropertyRecord;
use App\Enums\ActivityType;
use App\Enums\PropertyStatus;
use App\Models\Address;
use App\Models\Company;
use App\Models\CrmConnection;
use App\Support\Postcode;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * Bulk-writes a synthetic portfolio for seeding. It writes directly with chunked
 * inserts (rather than through the importer) so thousands of properties seed quickly,
 * and builds a plausible activity history for every listing.
 */
class PortfolioWriter
{
    private const CHUNK = 500;

    public function __construct(private Company $company, private ?CrmConnection $connection, private CrmSampleFormatter $formatter, int $seed)
    {
        mt_srand($seed);
    }

    /** @param  list<PropertyRecord>  $records */
    public function write(array $records): array
    {
        $provider = $this->connection?->provider?->value;
        $now = now();

        // Addresses: one per physical place (UPRN, or exact address key when there is no UPRN).
        $addressRows = [];
        $addressKeyFor = [];

        foreach ($records as $i => $record) {
            $attributes = $record->address->toAttributes();
            $matchKey = Address::matchKeyFor($attributes);
            $key = $attributes['uprn'] ? 'u:'.$attributes['uprn'] : 'k:'.$matchKey;
            $addressKeyFor[$i] = $key;

            $addressRows[$key] ??= [
                'public_id' => (string) Str::ulid(),
                'company_id' => $this->company->id,
                ...$attributes,
                'postcode' => Postcode::format($attributes['postcode']),
                'postcode_normalised' => Postcode::normalise($attributes['postcode']),
                'match_key' => $matchKey,
                'country' => 'GB',
                'created_at' => $record->createdAt ?? $now,
                'updated_at' => $record->updatedAt ?? $now,
            ];
        }

        $this->insert('addresses', array_values($addressRows));
        $addressIds = $this->ids('addresses', array_column($addressRows, 'public_id'));

        // Owners: one per external reference.
        $ownerRows = [];

        foreach ($records as $record) {
            foreach ($record->owners as $owner) {
                $ownerRows[$owner->externalReference] ??= $this->ownerRow($owner, $provider, $record->createdAt ?? $now);
            }
        }

        $this->insert('owners', array_values($ownerRows));
        $ownerIds = $this->ids('owners', array_column($ownerRows, 'public_id'));

        // Properties.
        $propertyRows = [];

        foreach ($records as $i => $record) {
            $propertyRows[] = [
                'public_id' => (string) Str::ulid(),
                'company_id' => $this->company->id,
                'address_id' => $addressIds[$addressRows[$addressKeyFor[$i]]['public_id']],
                'crm_connection_id' => $this->connection?->id,
                'source_provider' => $provider,
                'external_reference' => $record->externalReference,
                'property_type' => $record->propertyType?->value,
                'bedrooms' => $record->bedrooms,
                'bathrooms' => $record->bathrooms,
                'tenure' => $record->tenure?->value,
                'asking_price' => $record->askingPrice,
                'rental_price' => $record->rentalPrice,
                'rent_frequency' => $record->rentFrequency?->value,
                'status' => $record->status->value,
                'external_status' => null,
                'summary' => $record->summary,
                'listed_at' => $record->listedAt,
                'external_created_at' => $record->createdAt,
                'external_updated_at' => $record->updatedAt,
                'source_data' => json_encode($this->formatter->toNative($record)),
                'created_at' => $record->createdAt ?? $now,
                'updated_at' => $record->updatedAt ?? $now,
            ];
        }

        $this->insert('properties', $propertyRows);
        $propertyIds = $this->ids('properties', array_column($propertyRows, 'public_id'));

        // Ownerships and activity history.
        $ownershipRows = [];
        $activityRows = [];

        foreach ($records as $i => $record) {
            $propertyId = $propertyIds[$propertyRows[$i]['public_id']];

            foreach ($record->owners as $owner) {
                $ownershipRows[] = [
                    'public_id' => (string) Str::ulid(),
                    'company_id' => $this->company->id,
                    'property_id' => $propertyId,
                    'owner_id' => $ownerIds[$ownerRows[$owner->externalReference]['public_id']],
                    'is_vendor' => $owner->isVendor,
                    'is_landlord' => $owner->isLandlord,
                    'is_primary_contact' => $owner->isPrimaryContact,
                    'ownership_share' => count($record->owners) > 1 ? round(100 / count($record->owners), 2) : 100,
                    'started_at' => $record->createdAt?->subYears(mt_rand(1, 15))->toDateString(),
                    'ended_at' => null,
                    'source_provider' => $provider,
                    'created_at' => $record->createdAt ?? $now,
                    'updated_at' => $record->createdAt ?? $now,
                ];
            }

            array_push($activityRows, ...$this->history($record, $propertyId, $provider));
        }

        $this->insert('ownerships', $ownershipRows);
        $this->insert('property_activities', $activityRows);

        return [
            'addresses' => count($addressRows),
            'properties' => count($propertyRows),
            'owners' => count($ownerRows),
            'ownerships' => count($ownershipRows),
            'activities' => count($activityRows),
        ];
    }

    private function ownerRow(OwnerRecord $owner, ?string $provider, CarbonImmutable|\DateTimeInterface $createdAt): array
    {
        return [
            'public_id' => (string) Str::ulid(),
            'company_id' => $this->company->id,
            'crm_connection_id' => $this->connection?->id,
            'source_provider' => $provider,
            'external_reference' => $owner->externalReference,
            'owner_type' => $owner->ownerType->value,
            'title' => $owner->title,
            'first_name' => $owner->firstName,
            'last_name' => $owner->lastName,
            'organisation_name' => $owner->organisationName,
            'display_name' => $owner->displayName() ?: 'Unnamed owner',
            'email' => $owner->email,
            'phone' => $owner->phone,
            'mobile' => $owner->mobile,
            'created_at' => $createdAt,
            'updated_at' => $createdAt,
        ];
    }

    /**
     * A plausible event history consistent with the listing's current status.
     *
     * @return list<array<string, mixed>>
     */
    private function history(PropertyRecord $record, int $propertyId, ?string $provider): array
    {
        $created = $record->createdAt ?? CarbonImmutable::now()->subYear();
        $end = $record->updatedAt && $record->updatedAt->greaterThan($created) ? $record->updatedAt : $created->addDays(30);
        $events = [];
        $add = function (ActivityType $type, CarbonImmutable $date, array $metadata = [], ?string $description = null) use (&$events) {
            $events[] = [$type, $date, $metadata, $description];
        };

        $add(ActivityType::PropertyCreated, $created, array_filter(['external_reference' => $record->externalReference]));

        foreach ($record->owners as $owner) {
            $meta = ['owner_name' => $owner->displayName(), 'owner_reference' => $owner->externalReference];

            if ($owner->isVendor) {
                $add(ActivityType::VendorAssociated, $created->addMinutes(5), $meta, $owner->displayName().' associated as vendor');
            }

            if ($owner->isLandlord) {
                $add(ActivityType::LandlordAssociated, $created->addMinutes(6), $meta, $owner->displayName().' associated as landlord');
            }
        }

        $status = $record->status;
        $isLetting = $record->rentalPrice !== null || $status->isLettings();

        if ($status !== PropertyStatus::Valuation) {
            $listed = $record->listedAt ? CarbonImmutable::instance($record->listedAt)->setTime(9, 0) : $created->addDay();
            $path = $isLetting
                ? [PropertyStatus::ToLet, PropertyStatus::LetAgreed, PropertyStatus::Let]
                : [PropertyStatus::ForSale, PropertyStatus::UnderOffer, PropertyStatus::SoldSubjectToContract, PropertyStatus::Sold];

            $add(
                $isLetting ? ActivityType::ListedForRent : ActivityType::ListedForSale,
                $listed,
                $isLetting ? ['rental_price' => $record->rentalPrice] : ['asking_price' => $record->askingPrice],
            );

            // A price reduction on a share of sales listings.
            if (! $isLetting && $record->askingPrice && mt_rand(1, 100) <= 30) {
                $original = (int) (round($record->askingPrice * (1 + mt_rand(2, 6) / 100) / 5000) * 5000);
                $events[count($events) - 1][2]['asking_price'] = $original;
                $add(ActivityType::AskingPriceChanged, $this->between($listed, $end, 0.3), ['from' => $original, 'to' => $record->askingPrice]);
            }

            $target = $status === PropertyStatus::Withdrawn ? mt_rand(0, $isLetting ? 0 : 1) : array_search($status, $path, true);
            $previous = $path[0];

            for ($step = 1; $step <= (int) $target; $step++) {
                $date = $this->between($listed, $end, 0.35 + 0.6 * $step / count($path));
                $add(ActivityType::StatusChanged, $date, ['from' => $previous->value, 'to' => $path[$step]->value], sprintf('Status changed from %s to %s', $previous->label(), $path[$step]->label()));

                if ($path[$step] === PropertyStatus::Sold) {
                    $add(ActivityType::Sold, $date, ['price' => $record->askingPrice]);
                } elseif ($path[$step] === PropertyStatus::Let) {
                    $add(ActivityType::Let, $date, ['rent' => $record->rentalPrice]);
                }

                $previous = $path[$step];
            }

            if ($status === PropertyStatus::Withdrawn) {
                $add(ActivityType::StatusChanged, $end, ['from' => $previous->value, 'to' => PropertyStatus::Withdrawn->value], sprintf('Status changed from %s to Withdrawn', $previous->label()));
                $add(ActivityType::Withdrawn, $end);
            }
        }

        return array_map(fn ($event) => [
            'public_id' => (string) Str::ulid(),
            'company_id' => $this->company->id,
            'property_id' => $propertyId,
            'crm_connection_id' => $this->connection?->id,
            'data_import_id' => null,
            'user_id' => null,
            'event_type' => $event[0]->value,
            'event_date' => $event[1],
            'source' => $provider ?? 'manual',
            'description' => $event[3] ?? $event[0]->label(),
            'metadata' => $event[2] ? json_encode($event[2]) : null,
            'created_at' => $event[1],
            'updated_at' => $event[1],
        ], $events);
    }

    private function between(CarbonImmutable $from, CarbonImmutable $to, float $fraction): CarbonImmutable
    {
        $seconds = max(0, $to->getTimestamp() - $from->getTimestamp());

        return $from->addSeconds((int) ($seconds * min(1, max(0, $fraction))));
    }

    private function insert(string $table, array $rows): void
    {
        foreach (array_chunk($rows, self::CHUNK) as $chunk) {
            DB::table($table)->insert($chunk);
        }
    }

    /** @return array<string, int> public_id => id */
    private function ids(string $table, array $publicIds): array
    {
        $map = [];

        foreach (array_chunk($publicIds, 1000) as $chunk) {
            $map += DB::table($table)->whereIn('public_id', $chunk)->pluck('id', 'public_id')->all();
        }

        return $map;
    }
}
