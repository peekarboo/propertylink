<?php

namespace Database\Factories;

use App\Enums\OwnerType;
use App\Models\Company;
use App\Models\Owner;
use Illuminate\Database\Eloquent\Factories\Factory;

/** @extends Factory<Owner> */
class OwnerFactory extends Factory
{
    public function definition(): array
    {
        return [
            'company_id' => Company::factory(),
            'owner_type' => OwnerType::Individual,
            'title' => 'Ms',
            'first_name' => fake()->firstName(),
            'last_name' => fake()->lastName(),
            'email' => fake()->unique()->safeEmail(),
            'mobile' => '07700 900'.fake()->numerify('###'),
        ];
    }

    public function forCompany(Company $company): static
    {
        return $this->state(fn () => ['company_id' => $company->id]);
    }

    public function organisation(): static
    {
        return $this->state(fn () => [
            'owner_type' => OwnerType::Organisation,
            'title' => null,
            'first_name' => null,
            'last_name' => null,
            'organisation_name' => fake()->lastName().' Property Investments Ltd',
        ]);
    }
}
