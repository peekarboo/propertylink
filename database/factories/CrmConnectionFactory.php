<?php

namespace Database\Factories;

use App\Enums\CrmProvider;
use App\Models\Company;
use App\Models\CrmConnection;
use Illuminate\Database\Eloquent\Factories\Factory;

/** @extends Factory<CrmConnection> */
class CrmConnectionFactory extends Factory
{
    public function definition(): array
    {
        return [
            'company_id' => Company::factory(),
            'provider' => CrmProvider::EstateConnect,
            'name' => 'EstateConnect sandbox',
            'credentials' => ['api_key' => 'ec_sandbox_'.fake()->lexify('????????')],
            'is_active' => false,
        ];
    }

    public function active(): static
    {
        return $this->state(fn () => ['is_active' => true]);
    }

    public function propertyFlow(): static
    {
        return $this->state(fn () => [
            'provider' => CrmProvider::PropertyFlow,
            'name' => 'PropertyFlow sandbox',
            'credentials' => ['agency_id' => '4417', 'api_key' => 'pf_test_'.fake()->lexify('????????')],
        ]);
    }

    public function realtyBase(): static
    {
        return $this->state(fn () => [
            'provider' => CrmProvider::RealtyBase,
            'name' => 'RealtyBase sandbox',
            'credentials' => ['username' => 'agency.user', 'password' => 'rb-sandbox-'.fake()->lexify('????????')],
        ]);
    }
}
