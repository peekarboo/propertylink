<?php

namespace Database\Factories;

use App\Models\Owner;
use App\Models\Ownership;
use App\Models\Property;
use Illuminate\Database\Eloquent\Factories\Factory;

/** @extends Factory<Ownership> */
class OwnershipFactory extends Factory
{
    public function definition(): array
    {
        return [
            'property_id' => Property::factory(),
            'owner_id' => fn (array $attributes) => Owner::factory()->create([
                'company_id' => Property::withoutGlobalScopes()->find($attributes['property_id'])->company_id,
            ])->id,
            'company_id' => fn (array $attributes) => Property::withoutGlobalScopes()->find($attributes['property_id'])->company_id,
            'is_vendor' => true,
            'is_landlord' => false,
        ];
    }
}
