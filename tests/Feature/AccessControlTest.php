<?php

use App\Models\Company;
use App\Models\CrmConnection;
use App\Models\User;

test('guests are redirected to log in', function (string $route) {
    $this->get(route($route))->assertRedirect(route('login'));
})->with(['dashboard', 'properties.index', 'owners.index', 'imports.index', 'crm-connections.index', 'companies.index']);

test('the API requires a token', function () {
    $this->getJson('/api/v1/properties')->assertUnauthorized();
});

test('public registration is disabled', function () {
    $this->get('/register')->assertNotFound();
});

test('API tokens are issued for valid credentials only', function () {
    $user = companyUser();

    $this->postJson('/api/v1/auth/token', ['email' => $user->email, 'password' => 'wrong', 'device_name' => 't'])
        ->assertUnprocessable()->assertJsonValidationErrors('email');

    $token = $this->postJson('/api/v1/auth/token', ['email' => $user->email, 'password' => 'password', 'device_name' => 't'])
        ->assertCreated()->json('token');

    $this->getJson('/api/v1/me', ['Authorization' => 'Bearer '.$token])
        ->assertOk()->assertJsonPath('data.email', $user->email);
});

test('only platform admins can create companies', function () {
    $this->actingAs(companyAdmin())->post(route('companies.store'), ['name' => 'New Co'])->assertForbidden();

    $this->actingAs(platformAdmin())->post(route('companies.store'), ['name' => 'New Co', 'email' => 'hello@newco.example.com'])
        ->assertRedirect();

    expect(Company::where('name', 'New Co')->exists())->toBeTrue();
});

test('company admins can update their own company but members cannot', function () {
    $company = Company::factory()->create();

    $this->actingAs(companyUser($company))->patch(route('companies.update', $company->public_id), ['name' => 'Renamed'])->assertForbidden();
    $this->actingAs(companyAdmin($company))->patch(route('companies.update', $company->public_id), ['name' => 'Renamed'])->assertRedirect();

    expect($company->fresh()->name)->toBe('Renamed');
});

test('members cannot manage CRM connections', function () {
    $user = companyUser();
    $connection = CrmConnection::factory()->create(['company_id' => $user->company_id]);

    $this->actingAs($user)->get(route('crm-connections.create'))->assertForbidden();
    $this->actingAs($user)->post(route('crm-connections.activate', $connection->public_id))->assertForbidden();
    $this->actingAs($user)->get(route('crm-connections.index'))->assertOk();
});

test('company admins add users to their own company', function () {
    $admin = companyAdmin();

    $this->actingAs($admin)->post(route('companies.users.store', $admin->company->public_id), [
        'name' => 'New Agent', 'email' => 'new.agent@example.com', 'role' => 'member', 'password' => 'a-long-password',
    ])->assertRedirect()->assertSessionHasNoErrors();

    expect(User::where('email', 'new.agent@example.com')->first()->company_id)->toBe($admin->company_id);
});
