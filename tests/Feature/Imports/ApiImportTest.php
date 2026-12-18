<?php

use App\Enums\ImportStatus;
use App\Models\Company;
use App\Models\CrmConnection;
use App\Models\DataImport;
use App\Models\Property;
use Illuminate\Support\Str;

beforeEach(function () {
    routeCrmCallsToSimulator();
    config(['crm.simulator.records_per_account' => 60]);
    $this->company = Company::factory()->create();
    $this->user = companyAdmin($this->company);
});

test('the active connection is imported through each provider\'s paginated API', function (string $state, string $provider) {
    $connection = CrmConnection::factory()->{$state}()->create(['company_id' => $this->company->id, 'is_active' => true]);

    $this->actingAs($this->user)->post(route('imports.api'))->assertRedirect();

    $import = DataImport::sole();
    expect($import->status)->toBe(ImportStatus::Completed)
        ->and($import->provider->value)->toBe($provider)
        ->and($import->crm_connection_id)->toBe($connection->id)
        ->and($import->total_records)->toBe(60)
        ->and($import->created_count)->toBe(60)
        ->and(Property::where('crm_connection_id', $connection->id)->count())->toBe(60)
        ->and($connection->fresh()->last_synced_at)->not->toBeNull();

    // A second run finds every record unchanged.
    $this->actingAs($this->user)->post(route('imports.api'));
    expect(DataImport::latest('id')->first()->unchanged_count)->toBe(60)
        ->and(Property::count())->toBe(60);
})->with([
    'EstateConnect (page/pageSize)' => ['active', 'estateconnect'],
    'PropertyFlow (cursor)' => ['propertyFlow', 'propertyflow'],
    'RealtyBase (OData $skip/$top)' => ['realtyBase', 'realtybase'],
]);

test('an API import needs an active connection', function () {
    CrmConnection::factory()->create(['company_id' => $this->company->id]);

    $this->actingAs($this->user)->post(route('imports.api'))->assertSessionHasErrors('crm_connection');
    expect(DataImport::count())->toBe(0);
});

test('an authentication failure fails the import with the provider\'s message', function () {
    CrmConnection::factory()->active()->create(['company_id' => $this->company->id, 'credentials' => ['api_key' => 'bogus']]);

    $this->actingAs($this->user)->post(route('imports.api'));

    $import = DataImport::sole();
    expect($import->status)->toBe(ImportStatus::Failed)
        ->and($import->error_message)->toContain('401');
});

test('the simulator rejects requests without valid credentials', function () {
    $this->getJson('/simulated-crm/estateconnect/v2/properties')->assertUnauthorized();
    $this->getJson('/simulated-crm/propertyflow/api/listings', ['X-PF-Api-Key' => 'pf_test_'.Str::random(16)])->assertUnauthorized();
    $this->getJson('/simulated-crm/realtybase/odata/Properties', ['Authorization' => 'Basic '.base64_encode('user:wrong')])->assertUnauthorized();

    $this->getJson('/simulated-crm/estateconnect/v2/properties?pageSize=5', ['Authorization' => 'Bearer ec_sandbox_'.Str::random(16)])
        ->assertOk()->assertJsonCount(5, 'properties')->assertJsonPath('pagination.totalItems', 60);
});
