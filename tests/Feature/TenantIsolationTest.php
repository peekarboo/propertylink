<?php

use App\Models\Address;
use App\Models\Company;
use App\Models\CrmConnection;
use App\Models\DataImport;
use App\Models\Owner;
use App\Models\Ownership;
use App\Models\Property;
use Laravel\Sanctum\Sanctum;

beforeEach(function () {
    $this->mine = Company::factory()->create(['name' => 'Mine']);
    $this->theirs = Company::factory()->create(['name' => 'Theirs']);
    $this->user = companyAdmin($this->mine);

    $this->myProperty = Property::factory()->forCompany($this->mine)->create();
    $this->theirProperty = Property::factory()->forCompany($this->theirs)->create();
    $this->theirOwner = Owner::factory()->forCompany($this->theirs)->create();
    $this->theirOwnership = Ownership::factory()->create(['property_id' => $this->theirProperty->id]);
    $this->theirConnection = CrmConnection::factory()->active()->create(['company_id' => $this->theirs->id]);
});

test('web index pages only list the current company\'s records', function () {
    $this->actingAs($this->user)
        ->get(route('properties.index'))
        ->assertOk()
        ->assertInertia(fn ($page) => $page
            ->component('properties/Index')
            ->has('properties.data', 1)
            ->where('properties.data.0.id', $this->myProperty->public_id));
});

test('another company\'s records are not found on the web', function (string $route, Closure $param) {
    $this->actingAs($this->user)->get(route($route, $param->call($this)))->assertNotFound();
})->with([
    'property' => ['properties.show', fn () => $this->theirProperty->public_id],
    'property edit' => ['properties.edit', fn () => $this->theirProperty->public_id],
    'address' => ['addresses.show', fn () => Address::withoutGlobalScopes()->find($this->theirProperty->address_id)->public_id],
    'owner' => ['owners.show', fn () => $this->theirOwner->public_id],
    'connection edit' => ['crm-connections.edit', fn () => $this->theirConnection->public_id],
]);

test('another company\'s records cannot be changed on the web', function () {
    $this->actingAs($this->user)
        ->patch(route('properties.update', $this->theirProperty->public_id), ['status' => 'withdrawn'])
        ->assertNotFound();
    $this->actingAs($this->user)
        ->delete(route('ownerships.destroy', $this->theirOwnership->public_id))
        ->assertNotFound();
    $this->actingAs($this->user)
        ->post(route('crm-connections.activate', $this->theirConnection->public_id))
        ->assertNotFound();

    expect($this->theirProperty->fresh()->status->value)->toBe('for_sale')
        ->and(Ownership::withoutGlobalScopes()->whereKey($this->theirOwnership->id)->exists())->toBeTrue();
});

test('records from another company cannot be referenced when linking', function () {
    $this->actingAs($this->user)
        ->post(route('ownerships.store'), [
            'property_id' => $this->myProperty->public_id,
            'owner_id' => $this->theirOwner->public_id,
            'is_vendor' => true,
        ])
        ->assertSessionHasErrors('owner_id');
});

test('the API only exposes the token holder\'s company', function () {
    Sanctum::actingAs($this->user);

    $this->getJson('/api/v1/properties')->assertOk()->assertJsonCount(1, 'data')
        ->assertJsonPath('data.0.id', $this->myProperty->public_id);
    $this->getJson('/api/v1/properties/'.$this->theirProperty->public_id)->assertNotFound();
    $this->getJson('/api/v1/owners/'.$this->theirOwner->public_id)->assertNotFound();
    $this->patchJson('/api/v1/properties/'.$this->theirProperty->public_id, ['bedrooms' => 9])->assertNotFound();
    $this->deleteJson('/api/v1/ownerships/'.$this->theirOwnership->public_id)->assertNotFound();
    $this->getJson('/api/v1/companies/'.$this->theirs->public_id)->assertForbidden();
});

test('a company user cannot choose another company with the header', function () {
    Sanctum::actingAs($this->user);

    $this->getJson('/api/v1/properties', ['X-Company-Id' => $this->theirs->public_id])
        ->assertOk()
        ->assertJsonPath('data.0.id', $this->myProperty->public_id);
});

test('a platform admin chooses the company with the X-Company-Id header', function () {
    Sanctum::actingAs(platformAdmin());

    $this->getJson('/api/v1/properties', ['X-Company-Id' => $this->theirs->public_id])
        ->assertOk()
        ->assertJsonCount(1, 'data')
        ->assertJsonPath('data.0.id', $this->theirProperty->public_id);

    $this->getJson('/api/v1/properties', ['X-Company-Id' => 'nope'])->assertNotFound();
});

test('a platform admin switches company on the web', function () {
    $admin = platformAdmin();

    $this->actingAs($admin)->post(route('companies.switch', $this->theirs->public_id))->assertRedirect();
    $this->actingAs($admin)->get(route('properties.index'))
        ->assertInertia(fn ($page) => $page->where('properties.data.0.id', $this->theirProperty->public_id)
            ->where('currentCompany.id', $this->theirs->public_id));
});

test('company users cannot switch company', function () {
    $this->actingAs($this->user)->post(route('companies.switch', $this->theirs->public_id))->assertForbidden();
});

test('users of an inactive company are refused', function () {
    $this->mine->update(['is_active' => false]);

    $this->actingAs($this->user)->get(route('dashboard'))->assertForbidden();
});

test('imports are scoped to the company', function () {
    $theirImport = DataImport::create([
        'company_id' => $this->theirs->id, 'provider' => 'estateconnect', 'source_type' => 'json', 'status' => 'completed',
    ]);

    $this->actingAs($this->user)->get(route('imports.show', $theirImport->public_id))->assertNotFound();
});

test('scoped queries return nothing when no company is selected', function () {
    app(\App\Support\Tenancy\TenantContext::class)->enforce();

    expect(Property::count())->toBe(0);
    app(\App\Support\Tenancy\TenantContext::class)->clear();
    expect(Property::count())->toBe(2);
});
