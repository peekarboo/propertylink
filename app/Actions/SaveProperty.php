<?php

namespace App\Actions;

use App\Models\Address;
use App\Models\Property;
use Illuminate\Support\Arr;
use Illuminate\Support\Facades\DB;

/**
 * Creates or updates a property listing from validated input, attaching it to
 * an existing address or creating / updating the address as needed.
 */
class SaveProperty
{
    public function handle(array $data, ?Property $property = null): Property
    {
        return DB::transaction(function () use ($data, $property) {
            $property ??= new Property;
            $address = $this->resolveAddress($data, $property);

            $property->fill(Arr::except($data, ['address', 'address_id']));

            if ($address) {
                $property->address()->associate($address);
            }

            $property->save();

            return $property->load('address');
        });
    }

    private function resolveAddress(array $data, Property $property): ?Address
    {
        if (! empty($data['address_id'])) {
            return Address::query()->where('public_id', $data['address_id'])->firstOrFail();
        }

        if (! isset($data['address']) || ! is_array($data['address'])) {
            return null;
        }

        $attributes = Arr::only($data['address'], array_keys(\App\Http\Requests\AddressRequest::fieldRules()));

        // Editing a listing's address edits that physical address record.
        if ($property->exists && $property->address) {
            $property->address->fill($attributes)->save();

            return $property->address;
        }

        if (! empty($attributes['uprn']) && $existing = Address::query()->where('uprn', $attributes['uprn'])->first()) {
            return $existing;
        }

        return Address::create($attributes);
    }
}
