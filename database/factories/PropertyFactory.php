<?php

namespace Database\Factories;

use App\Enums\PropertyStatus;
use App\Enums\PropertyType;
use App\Enums\Tenure;
use App\Models\Address;
use App\Models\Company;
use App\Models\Property;
use Illuminate\Database\Eloquent\Factories\Factory;

/** @extends Factory<Property> */
class PropertyFactory extends Factory
{
    public function definition(): array
    {
        return [
            'company_id' => Company::factory(),
            'address_id' => fn (array $attributes) => Address::factory()->create(['company_id' => $attributes['company_id']])->id,
            'property_type' => PropertyType::SemiDetached,
            'bedrooms' => fake()->numberBetween(1, 5),
            'bathrooms' => fake()->numberBetween(1, 3),
            'tenure' => Tenure::Freehold,
            'asking_price' => fake()->numberBetween(100, 900) * 1000,
            'status' => PropertyStatus::ForSale,
            'listed_at' => now()->subDays(10),
        ];
    }

    public function forCompany(Company $company): static
    {
        return $this->state(fn () => ['company_id' => $company->id]);
    }

    public function toLet(): static
    {
        return $this->state(fn () => [
            'status' => PropertyStatus::ToLet,
            'asking_price' => null,
            'rental_price' => fake()->numberBetween(600, 2500),
            'rent_frequency' => 'pcm',
        ]);
    }
}
