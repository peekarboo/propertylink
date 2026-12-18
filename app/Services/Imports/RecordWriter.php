<?php

namespace App\Services\Imports;

use App\Crm\Data\AddressRecord;
use App\Crm\Data\OwnerRecord;
use App\Crm\Data\PropertyRecord;
use App\Models\Address;
use App\Models\DataImport;
use App\Models\DataImportRow;
use App\Models\Owner;
use App\Models\Ownership;
use App\Models\Property;
use App\Services\Activity\ActivitySource;
use Illuminate\Support\Facades\DB;

/**
 * Creates or updates a property listing, its address, owners and ownership roles
 * from a validated record, keyed on the provider-specific external identifiers.
 * Must run inside a tenant context for the import's company.
 */
class RecordWriter
{
    /** Attributes that are bookkeeping only and do not count as a change to the record. */
    private const IGNORED_FOR_CHANGES = ['source_import_id', 'source_data', 'crm_connection_id', 'updated_at'];

    /** @var array<string, int> */
    public array $stats = [];

    public function __construct(private ActivitySource $activitySource) {}

    /**
     * @return array{outcome: string, property: Property}
     */
    public function write(PropertyRecord $record, DataImport $import): array
    {
        $provider = $import->provider;

        return DB::transaction(fn () => $this->activitySource->runWith([
            'source' => $provider->value,
            'crmConnectionId' => $import->crm_connection_id,
            'dataImportId' => $import->getKey(),
            'userId' => $import->user_id,
            'eventDate' => null,
        ], function () use ($record, $import, $provider) {
            $property = Property::query()
                ->where('source_provider', $provider->value)
                ->where('external_reference', $record->externalReference)
                ->first();

            $isNew = $property === null;
            $address = $this->resolveAddress($record->address);

            $property ??= new Property([
                'source_provider' => $provider,
                'external_reference' => $record->externalReference,
            ]);

            $property->fill($record->toPropertyAttributes());
            $property->address_id = $address->getKey();
            $property->crm_connection_id = $import->crm_connection_id;
            $property->source_import_id = $import->getKey();
            $property->source_data = $record->raw;

            $changed = $isNew || array_diff(array_keys($property->getDirty()), self::IGNORED_FOR_CHANGES) !== [];

            $this->activitySource->eventDate = $isNew ? $record->createdAt : $record->updatedAt;
            $property->save();

            $ownersChanged = $this->syncOwners($property, $record->owners, $import);

            return [
                'outcome' => $isNew ? DataImportRow::OUTCOME_CREATED : ($changed || $ownersChanged ? DataImportRow::OUTCOME_UPDATED : 'unchanged'),
                'property' => $property,
            ];
        }));
    }

    /**
     * Reuse an existing address when the UPRN, or failing that the exact address key, matches.
     */
    private function resolveAddress(AddressRecord $record): Address
    {
        $attributes = $record->toAttributes();
        $address = null;

        if ($record->uprn) {
            $address = Address::query()->where('uprn', $record->uprn)->first();
        }

        if (! $address && ($key = Address::matchKeyFor($attributes))) {
            $address = Address::query()->where('match_key', $key)
                ->where(fn ($q) => $record->uprn ? $q->whereNull('uprn')->orWhere('uprn', $record->uprn) : $q)
                ->first();
        }

        if (! $address) {
            $this->bump('addresses_created');

            return Address::create($attributes);
        }

        // Fill in details the stored address is missing, without overwriting known values with blanks.
        foreach ($attributes as $key => $value) {
            if ($value !== null && $value !== '' && blank($address->{$key})) {
                $address->{$key} = $value;
            }
        }

        $address->save();
        $this->bump('addresses_matched');

        return $address;
    }

    /**
     * @param  list<OwnerRecord>  $owners
     */
    private function syncOwners(Property $property, array $owners, DataImport $import): bool
    {
        $changed = false;
        $keepOwnerIds = [];

        foreach ($owners as $record) {
            $owner = Owner::query()
                ->where('source_provider', $import->provider->value)
                ->where('external_reference', $record->externalReference)
                ->first();

            if (! $owner) {
                $owner = new Owner([
                    'source_provider' => $import->provider,
                    'external_reference' => $record->externalReference,
                ]);
                $this->bump('owners_created');
            }

            $owner->fill(array_filter($record->toAttributes(), fn ($v) => $v !== null) + ['owner_type' => $record->ownerType]);
            $owner->crm_connection_id = $import->crm_connection_id;
            $owner->source_import_id = $import->getKey();

            if ($owner->exists && array_diff(array_keys($owner->getDirty()), self::IGNORED_FOR_CHANGES) !== []) {
                $this->bump('owners_updated');
                $changed = true;
            }

            $owner->save();
            $keepOwnerIds[] = $owner->getKey();

            $ownership = Ownership::query()
                ->where('property_id', $property->getKey())
                ->where('owner_id', $owner->getKey())
                ->first() ?? new Ownership([
                    'property_id' => $property->getKey(),
                    'owner_id' => $owner->getKey(),
                    'source_provider' => $import->provider,
                ]);

            $ownership->fill([
                'is_vendor' => $record->isVendor,
                'is_landlord' => $record->isLandlord,
                'is_primary_contact' => $record->isPrimaryContact,
            ]);

            if (! $ownership->exists) {
                $this->bump('ownerships_created');
                $changed = $changed || $property->wasRecentlyCreated === false;
            } elseif ($ownership->isDirty()) {
                $changed = true;
            }

            $ownership->save();
        }

        // Ownerships that came from this provider but are no longer in the CRM record are removed.
        $removed = Ownership::query()
            ->where('property_id', $property->getKey())
            ->where('source_provider', $import->provider->value)
            ->whereNotIn('owner_id', $keepOwnerIds)
            ->delete();

        if ($removed) {
            $this->bump('ownerships_removed', $removed);
        }

        return $changed || $removed > 0;
    }

    private function bump(string $key, int $by = 1): void
    {
        $this->stats[$key] = ($this->stats[$key] ?? 0) + $by;
    }
}
