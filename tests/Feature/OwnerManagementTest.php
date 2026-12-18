<?php

use App\Enums\ActivityType;
use App\Models\Company;
use App\Models\Owner;
use App\Models\Ownership;
use App\Models\Property;

beforeEach(function () {
    $this->company = Company::factory()->create();
    $this->user = companyUser($this->company);
});

test('individual and organisation owners are created with validation', function () {
    $this->actingAs($this->user);

    $this->post(route('owners.store'), ['owner_type' => 'individual', 'first_name' => 'Ana'])
        ->assertSessionHasErrors('last_name');
    $this->post(route('owners.store'), ['owner_type' => 'organisation'])
        ->assertSessionHasErrors('organisation_name');
    $this->post(route('owners.store'), ['owner_type' => 'individual', 'last_name' => 'Okafor', 'email' => 'not-an-email'])
        ->assertSessionHasErrors('email');

    $this->post(route('owners.store'), ['owner_type' => 'individual', 'title' => 'Dr', 'first_name' => 'Ana', 'last_name' => 'Okafor', 'email' => 'ana@example.com'])
        ->assertRedirect()->assertSessionHasNoErrors();
    $this->post(route('owners.store'), ['owner_type' => 'organisation', 'organisation_name' => 'Brook Lettings Ltd'])
        ->assertRedirect()->assertSessionHasNoErrors();

    expect(Owner::pluck('display_name')->sort()->values()->all())->toBe(['Brook Lettings Ltd', 'Dr Ana Okafor']);
});

test('owners are updated', function () {
    $owner = Owner::factory()->forCompany($this->company)->create();

    $this->actingAs($this->user)->patch(route('owners.update', $owner->public_id), ['phone' => '01632 960123'])
        ->assertRedirect()->assertSessionHasNoErrors();

    expect($owner->fresh()->phone)->toBe('01632 960123');
});

test('vendor and landlord roles belong to each property relationship', function () {
    $owner = Owner::factory()->forCompany($this->company)->create();
    $house = Property::factory()->forCompany($this->company)->create();
    $flat = Property::factory()->forCompany($this->company)->toLet()->create();

    $this->actingAs($this->user);
    $this->post(route('ownerships.store'), ['property_id' => $house->public_id, 'owner_id' => $owner->public_id, 'is_vendor' => true])
        ->assertSessionHasNoErrors();
    $this->post(route('ownerships.store'), ['property_id' => $flat->public_id, 'owner_id' => $owner->public_id, 'is_landlord' => true])
        ->assertSessionHasNoErrors();

    expect($owner->ownerships()->count())->toBe(2)
        ->and(Owner::vendors()->pluck('id')->all())->toBe([$owner->id])
        ->and(Owner::landlords()->pluck('id')->all())->toBe([$owner->id])
        ->and($house->ownerships()->sole()->roles())->toBe(['vendor'])
        ->and($flat->ownerships()->sole()->roles())->toBe(['landlord']);

    $this->get(route('vendors.index'))->assertInertia(fn ($page) => $page->has('owners.data', 1));
    $this->get(route('landlords.index'))->assertInertia(fn ($page) => $page->has('owners.data', 1));
});

test('a property can have several owners', function () {
    $property = Property::factory()->forCompany($this->company)->create();
    [$a, $b] = Owner::factory()->forCompany($this->company)->count(2)->create();

    $this->actingAs($this->user);
    foreach ([$a, $b] as $owner) {
        $this->post(route('ownerships.store'), ['property_id' => $property->public_id, 'owner_id' => $owner->public_id, 'is_vendor' => true, 'ownership_share' => 50]);
    }

    expect($property->owners()->count())->toBe(2);
});

test('an ownership needs at least one role and cannot be duplicated', function () {
    $property = Property::factory()->forCompany($this->company)->create();
    $owner = Owner::factory()->forCompany($this->company)->create();

    $this->actingAs($this->user);
    $this->post(route('ownerships.store'), ['property_id' => $property->public_id, 'owner_id' => $owner->public_id])
        ->assertSessionHasErrors('roles');
    $this->post(route('ownerships.store'), ['property_id' => $property->public_id, 'owner_id' => $owner->public_id, 'is_vendor' => true]);
    $this->post(route('ownerships.store'), ['property_id' => $property->public_id, 'owner_id' => $owner->public_id, 'is_landlord' => true])
        ->assertSessionHasErrors('owner_id');

    expect(Ownership::count())->toBe(1);
});

test('associating vendors and landlords is recorded as activity', function () {
    $property = Property::factory()->forCompany($this->company)->create();
    $owner = Owner::factory()->forCompany($this->company)->create();

    $this->actingAs($this->user)->post(route('ownerships.store'), [
        'property_id' => $property->public_id, 'owner_id' => $owner->public_id, 'is_vendor' => true, 'is_landlord' => true,
    ]);

    $types = $property->activities()->pluck('event_type')->map->value->all();
    expect($types)->toContain(ActivityType::VendorAssociated->value, ActivityType::LandlordAssociated->value);
});

test('roles can be changed and an ownership removed', function () {
    $ownership = Ownership::factory()->create(['property_id' => Property::factory()->forCompany($this->company)->create()->id]);

    $this->actingAs($this->user);
    $this->patch(route('ownerships.update', $ownership->public_id), ['is_vendor' => false, 'is_landlord' => true])->assertSessionHasNoErrors();
    expect($ownership->fresh()->roles())->toBe(['landlord']);

    $this->patch(route('ownerships.update', $ownership->public_id), ['is_vendor' => false, 'is_landlord' => false])->assertSessionHasErrors('roles');

    $this->delete(route('ownerships.destroy', $ownership->public_id))->assertRedirect();
    expect(Ownership::count())->toBe(0);
});

test('owner page lists their properties and roles', function () {
    $ownership = Ownership::factory()->create(['property_id' => Property::factory()->forCompany($this->company)->create()->id]);

    $this->actingAs($this->user)->get(route('owners.show', $ownership->owner->public_id))
        ->assertInertia(fn ($page) => $page->component('owners/Show')->has('ownerships', 1)->where('ownerships.0.roles', ['vendor']));
});
