<?php

use App\Models\Company;
use App\Models\Owner;
use App\Models\Ownership;
use App\Models\Property;
use Illuminate\Database\QueryException;
use Laravel\Sanctum\Sanctum;

beforeEach(function () {
    $this->company = Company::factory()->create();
    Sanctum::actingAs($this->user = companyUser($this->company));
});

test('properties are listed with pagination, filters and sorting', function () {
    Property::factory()->forCompany($this->company)->count(3)->create(['bedrooms' => 2]);
    $big = Property::factory()->forCompany($this->company)->create(['bedrooms' => 5, 'asking_price' => 950000]);

    $this->getJson('/api/v1/properties?per_page=2')
        ->assertOk()
        ->assertJsonCount(2, 'data')
        ->assertJsonPath('meta.total', 4)
        ->assertJsonStructure(['data' => [['id', 'status', 'address' => ['postcode']]], 'links', 'meta']);

    $this->getJson('/api/v1/properties?min_bedrooms=4')->assertJsonCount(1, 'data')->assertJsonPath('data.0.id', $big->public_id);
    $this->getJson('/api/v1/properties?sort=asking_price&direction=desc')->assertJsonPath('data.0.id', $big->public_id);
});

test('a property is created, read and updated', function () {
    $id = $this->postJson('/api/v1/properties', [
        'address' => ['flat_number' => 'Flat 2', 'building_name' => 'Mill House', 'street' => 'Canal Street', 'town' => 'Leeds', 'postcode' => 'LS1 4AB', 'uprn' => '900000000001'],
        'property_type' => 'flat',
        'bedrooms' => 1,
        'status' => 'to_let',
        'rental_price' => 950,
        'rent_frequency' => 'pcm',
        'source_provider' => 'estateconnect',
        'external_reference' => 'EC-PRP-123456',
    ])->assertCreated()->json('data.id');

    $this->getJson("/api/v1/properties/$id")
        ->assertOk()
        ->assertJsonPath('data.external_reference', 'EC-PRP-123456')
        ->assertJsonPath('data.address.uprn', '900000000001');

    $this->patchJson("/api/v1/properties/$id", ['status' => 'let'])->assertOk()->assertJsonPath('data.status', 'let');
    $this->getJson("/api/v1/properties/$id/activities")->assertOk()
        ->assertJsonFragment(['event_type' => 'property_let']);
});

test('API validation errors are returned as JSON', function () {
    $this->postJson('/api/v1/properties', ['status' => 'bogus', 'bedrooms' => -1])
        ->assertUnprocessable()
        ->assertJsonValidationErrors(['status', 'bedrooms', 'address']);

    $this->postJson('/api/v1/owners', ['owner_type' => 'individual', 'email' => 'nope'])
        ->assertUnprocessable()
        ->assertJsonValidationErrors(['last_name', 'email']);

    $this->postJson('/api/v1/ownerships', ['property_id' => 'missing', 'owner_id' => 'missing'])
        ->assertUnprocessable()
        ->assertJsonValidationErrors(['property_id', 'owner_id']);

    $this->getJson('/api/v1/properties/does-not-exist')->assertNotFound()->assertJsonStructure(['message']);
});

test('external references are unique per company and provider', function () {
    $payload = fn (string $provider) => [
        'address' => ['building_number' => '1', 'street' => 'High Street', 'town' => 'Bath', 'postcode' => 'BA1 1AA'],
        'status' => 'for_sale',
        'source_provider' => $provider,
        'external_reference' => 'REF-1',
    ];

    $this->postJson('/api/v1/properties', $payload('estateconnect'))->assertCreated();
    $this->postJson('/api/v1/properties', $payload('estateconnect'))->assertUnprocessable()->assertJsonValidationErrors('external_reference');
    $this->postJson('/api/v1/properties', $payload('propertyflow'))->assertCreated();

    Sanctum::actingAs(companyUser());
    $this->postJson('/api/v1/properties', $payload('estateconnect'))->assertCreated();

    expect(Property::withoutGlobalScopes()->where('external_reference', 'REF-1')->count())->toBe(3);
});

test('the database enforces external reference uniqueness', function () {
    Property::factory()->forCompany($this->company)->create(['source_provider' => 'estateconnect', 'external_reference' => 'EC-PRP-000001']);
    Property::factory()->forCompany($this->company)->create(['source_provider' => 'estateconnect', 'external_reference' => 'EC-PRP-000001']);
})->throws(QueryException::class);

test('owners, vendors and landlords are listed with their properties', function () {
    $property = Property::factory()->forCompany($this->company)->create();
    $vendor = Owner::factory()->forCompany($this->company)->create();
    $both = Owner::factory()->forCompany($this->company)->create();
    Ownership::factory()->create(['property_id' => $property->id, 'owner_id' => $vendor->id, 'company_id' => $this->company->id]);
    Ownership::factory()->create(['property_id' => $property->id, 'owner_id' => $both->id, 'company_id' => $this->company->id, 'is_landlord' => true]);

    $this->getJson('/api/v1/vendors')->assertJsonCount(2, 'data');
    $this->getJson('/api/v1/landlords')->assertJsonCount(1, 'data')->assertJsonPath('data.0.id', $both->public_id);
    $this->getJson("/api/v1/owners/{$both->public_id}/properties")
        ->assertJsonPath('data.0.roles', ['vendor', 'landlord'])
        ->assertJsonPath('data.0.property.id', $property->public_id);
    $this->getJson("/api/v1/properties/{$property->public_id}/owners")->assertJsonCount(2, 'data');
});

test('ownerships are managed through the API', function () {
    $property = Property::factory()->forCompany($this->company)->create();
    $owner = Owner::factory()->forCompany($this->company)->create();

    $id = $this->postJson('/api/v1/ownerships', ['property_id' => $property->public_id, 'owner_id' => $owner->public_id, 'is_landlord' => true])
        ->assertCreated()->assertJsonPath('data.roles', ['landlord'])->json('data.id');

    $this->patchJson("/api/v1/ownerships/$id", ['is_vendor' => true])->assertOk()->assertJsonPath('data.roles', ['vendor', 'landlord']);
    $this->deleteJson("/api/v1/ownerships/$id")->assertNoContent();
});

test('activity can be recorded and listed', function () {
    $property = Property::factory()->forCompany($this->company)->create();

    $this->postJson("/api/v1/properties/{$property->public_id}/activities", ['event_type' => 'property_withdrawn', 'description' => 'Vendor changed their mind', 'metadata' => ['reason' => 'personal']])
        ->assertCreated()
        ->assertJsonPath('data.event_type', 'property_withdrawn')
        ->assertJsonPath('data.source', 'manual');

    $this->postJson("/api/v1/properties/{$property->public_id}/activities", ['event_type' => 'made_up'])->assertUnprocessable();

    $this->getJson('/api/v1/activities?event_type=property_withdrawn')->assertJsonCount(1, 'data');
});

test('addresses, dashboard and providers endpoints respond', function () {
    Property::factory()->forCompany($this->company)->count(2)->create();

    $this->getJson('/api/v1/addresses')->assertOk()->assertJsonCount(2, 'data');
    $this->getJson('/api/v1/dashboard')->assertOk()->assertJsonPath('data.totals.properties', 2);
    $this->getJson('/api/v1/crm-providers')->assertOk()->assertJsonCount(3, 'data');
});
