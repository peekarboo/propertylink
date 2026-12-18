<?php

use App\Enums\ActivityType;
use App\Models\Address;
use App\Models\Company;
use App\Models\Property;

beforeEach(function () {
    $this->company = Company::factory()->create();
    $this->user = companyUser($this->company);
});

$address = [
    'building_number' => '12',
    'street' => 'Orchard Way',
    'town' => 'York',
    'postcode' => 'yo1 7ab',
];

test('a property is created with a new address', function () use ($address) {
    $this->actingAs($this->user)->post(route('properties.store'), [
        'address' => $address,
        'property_type' => 'semi_detached',
        'bedrooms' => 3,
        'status' => 'for_sale',
        'asking_price' => 285000,
    ])->assertRedirect()->assertSessionHasNoErrors();

    $property = Property::with('address')->sole();

    expect($property->company_id)->toBe($this->company->id)
        ->and($property->address->postcode)->toBe('YO1 7AB')
        ->and($property->address->single_line)->toContain('12 Orchard Way')
        ->and($property->public_id)->not->toBeEmpty();
});

test('a second listing at the same address reuses the address', function () use ($address) {
    $this->actingAs($this->user);
    $this->post(route('properties.store'), ['address' => $address, 'status' => 'for_sale', 'asking_price' => 250000]);
    $this->post(route('properties.store'), ['address' => $address, 'status' => 'to_let', 'rental_price' => 1100, 'rent_frequency' => 'pcm']);

    expect(Address::count())->toBe(1)->and(Property::count())->toBe(2);
});

test('property validation errors are returned', function () {
    $this->actingAs($this->user)->post(route('properties.store'), [
        'address' => ['town' => '', 'postcode' => 'not a postcode'],
        'status' => 'nope',
        'bedrooms' => 99,
        'rental_price' => 900,
    ])->assertSessionHasErrors(['address.town', 'address.postcode', 'address.street', 'status', 'bedrooms', 'rent_frequency']);

    expect(Property::count())->toBe(0);
});

test('updating a property records price and status activity', function () {
    $property = Property::factory()->forCompany($this->company)->create(['asking_price' => 300000]);

    $this->actingAs($this->user)->patch(route('properties.update', $property->public_id), [
        'asking_price' => 290000,
        'status' => 'sold_stc',
    ])->assertRedirect()->assertSessionHasNoErrors();

    $types = $property->activities()->pluck('event_type')->map->value->all();

    expect($types)->toContain(ActivityType::PropertyCreated->value, ActivityType::AskingPriceChanged->value, ActivityType::StatusChanged->value);

    $price = $property->activities()->where('event_type', ActivityType::AskingPriceChanged)->sole();
    expect($price->metadata)->toMatchArray(['from' => 300000, 'to' => 290000])
        ->and($price->company_id)->toBe($this->company->id)
        ->and($price->source)->toBe('manual');
});

test('properties can be searched, filtered and sorted', function () {
    $a = Property::factory()->forCompany($this->company)->create(['bedrooms' => 2, 'asking_price' => 200000]);
    $b = Property::factory()->forCompany($this->company)->create(['bedrooms' => 4, 'asking_price' => 450000]);
    Property::factory()->forCompany($this->company)->toLet()->create(['bedrooms' => 4]);
    $b->address->update(['street' => 'Distinctive Crescent']);

    $this->actingAs($this->user)->get(route('properties.index', ['search' => 'Distinctive']))
        ->assertInertia(fn ($page) => $page->has('properties.data', 1)->where('properties.data.0.id', $b->public_id));

    $this->actingAs($this->user)->get(route('properties.index', ['status' => 'for_sale', 'sort' => 'asking_price', 'direction' => 'asc']))
        ->assertInertia(fn ($page) => $page->has('properties.data', 2)
            ->where('properties.data.0.id', $a->public_id)
            ->where('properties.data.1.id', $b->public_id));

    $this->actingAs($this->user)->get(route('properties.index', ['min_bedrooms' => 3]))
        ->assertInertia(fn ($page) => $page->has('properties.data', 2));
});

test('unknown sort columns are ignored', function () {
    Property::factory()->forCompany($this->company)->create();

    $this->actingAs($this->user)->get(route('properties.index', ['sort' => 'password; drop table', 'direction' => 'sideways']))->assertOk();
});

test('the property page shows owners and the activity timeline', function () {
    $property = Property::factory()->forCompany($this->company)->create();

    $this->actingAs($this->user)->get(route('properties.show', $property->public_id))
        ->assertInertia(fn ($page) => $page->component('properties/Show')
            ->where('property.id', $property->public_id)
            ->has('activities'));
});

test('the dashboard shows company statistics', function () {
    Property::factory()->forCompany($this->company)->count(3)->create();
    Property::factory()->forCompany(Company::factory()->create())->count(5)->create();

    $this->actingAs($this->user)->get(route('dashboard'))
        ->assertInertia(fn ($page) => $page->component('Dashboard')->where('stats.totals.properties', 3));
});
