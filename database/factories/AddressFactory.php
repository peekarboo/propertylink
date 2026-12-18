<?php

namespace Database\Factories;

use App\Models\Address;
use App\Models\Company;
use Illuminate\Database\Eloquent\Factories\Factory;

/** @extends Factory<Address> */
class AddressFactory extends Factory
{
    public function definition(): array
    {
        return [
            'company_id' => Company::factory(),
            'building_number' => (string) fake()->numberBetween(1, 200),
            'street' => fake()->randomElement(['Mill Lane', 'Church Road', 'Station Street', 'Victoria Avenue']),
            'town' => fake()->randomElement(['Leeds', 'York', 'Bath', 'Bristol']),
            'county' => 'West Yorkshire',
            'postcode' => 'LS'.fake()->numberBetween(1, 28).' '.fake()->numberBetween(1, 9).strtoupper(fake()->lexify('??')),
            'uprn' => (string) fake()->unique()->numberBetween(900000000000, 999999999999),
        ];
    }

    public function flat(): static
    {
        return $this->state(fn () => [
            'flat_number' => (string) fake()->numberBetween(1, 30),
            'building_name' => fake()->randomElement(['Rose Court', 'Elm House', 'Kingfisher Point']),
        ]);
    }
}
