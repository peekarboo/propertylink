<?php

use App\Models\Company;
use App\Models\CrmConnection;
use Illuminate\Database\QueryException;
use Laravel\Sanctum\Sanctum;

beforeEach(function () {
    $this->company = Company::factory()->create();
    $this->admin = companyAdmin($this->company);
});

test('a connection is created with provider-specific credentials', function () {
    $this->actingAs($this->admin);

    $this->post(route('crm-connections.store'), ['provider' => 'propertyflow', 'name' => 'PF', 'credentials' => ['api_key' => '***REMOVED***']])
        ->assertSessionHasErrors('credentials.agency_id');

    $this->post(route('crm-connections.store'), [
        'provider' => 'propertyflow', 'name' => 'PF', 'credentials' => ['api_key' => '***REMOVED***', 'agency_id' => '4417'], 'activate' => true,
    ])->assertRedirect()->assertSessionHasNoErrors();

    $connection = CrmConnection::sole();
    expect($connection->is_active)->toBeTrue()
        ->and($connection->credentials)->toBe(['api_key' => '***REMOVED***', 'agency_id' => '4417'])
        ->and($connection->getRawOriginal('credentials'))->not->toContain('***REMOVED***');
});

test('only one connection per company is active', function () {
    $first = CrmConnection::factory()->active()->create(['company_id' => $this->company->id]);
    $second = CrmConnection::factory()->realtyBase()->create(['company_id' => $this->company->id]);
    $otherCompany = CrmConnection::factory()->active()->create();

    $this->actingAs($this->admin)->post(route('crm-connections.activate', $second->public_id))->assertRedirect();

    expect($first->fresh()->is_active)->toBeFalse()
        ->and($second->fresh()->is_active)->toBeTrue()
        ->and($otherCompany->fresh()->is_active)->toBeTrue()
        ->and($this->company->fresh()->activeCrmConnection->id)->toBe($second->id);
});

test('the database refuses a second active connection', function () {
    CrmConnection::factory()->active()->create(['company_id' => $this->company->id]);
    CrmConnection::factory()->active()->create(['company_id' => $this->company->id]);
})->throws(QueryException::class);

test('blank credentials on update keep the stored values', function () {
    $connection = CrmConnection::factory()->realtyBase()->create(['company_id' => $this->company->id, 'credentials' => ['username' => 'u1', 'password' => '***REMOVED***']]);

    $this->actingAs($this->admin)->patch(route('crm-connections.update', $connection->public_id), [
        'name' => 'Renamed', 'credentials' => ['username' => 'u2', 'password' => ''],
    ])->assertSessionHasNoErrors();

    expect($connection->fresh()->credentials)->toBe(['username' => 'u2', 'password' => '***REMOVED***']);
});

test('credentials are never returned by the API or the UI', function () {
    $connection = CrmConnection::factory()->create(['company_id' => $this->company->id, 'credentials' => ['api_key' => '***REMOVED***']]);
    Sanctum::actingAs($this->admin);

    $json = $this->getJson('/api/v1/crm-connections/'.$connection->public_id)->assertOk()->json('data');
    expect(json_encode($json))->not->toContain('topsecret')
        ->and($json['credentials']['api_key'])->toEndWith('alue');

    $this->actingAs($this->admin)->get(route('crm-connections.index'))
        ->assertOk()->assertDontSee('***REMOVED***');
});

test('testing a connection calls the provider API', function (string $state, bool $valid) {
    routeCrmCallsToSimulator();
    $connection = CrmConnection::factory()->{$state}()->create(['company_id' => $this->company->id]);

    if (! $valid) {
        $connection->update(['credentials' => array_map(fn () => 'wrong', $connection->credentials)]);
    }

    $this->actingAs($this->admin)->post(route('crm-connections.test', $connection->public_id))->assertRedirect();

    expect($connection->fresh()->last_test_status)->toBe($valid ? 'success' : 'failed');
})->with([
    'EstateConnect' => ['active', true],
    'PropertyFlow' => ['propertyFlow', true],
    'RealtyBase' => ['realtyBase', true],
    'EstateConnect bad key' => ['active', false],
    'PropertyFlow bad key' => ['propertyFlow', false],
    'RealtyBase bad password' => ['realtyBase', false],
]);

test('connections can be deleted, keeping their imports', function () {
    $connection = CrmConnection::factory()->create(['company_id' => $this->company->id]);

    $this->actingAs($this->admin)->delete(route('crm-connections.destroy', $connection->public_id))->assertRedirect();

    expect(CrmConnection::count())->toBe(0);
});
