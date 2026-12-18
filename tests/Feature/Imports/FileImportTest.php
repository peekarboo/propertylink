<?php

use App\Enums\ActivityType;
use App\Enums\ImportStatus;
use App\Models\Address;
use App\Models\Company;
use App\Models\DataImport;
use App\Models\Owner;
use App\Models\Property;
use App\Models\PropertyActivity;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;

beforeEach(function () {
    Storage::fake('local');
    $this->company = Company::factory()->create();
    $this->user = companyUser($this->company);
});

function upload(string $provider, string $sample, ?string $as = null): DataImport
{
    test()->actingAs(test()->user)->post(route('imports.store'), [
        'provider' => $provider,
        'file' => UploadedFile::fake()->createWithContent($as ?? basename($sample), file_get_contents(sampleFile($sample))),
    ])->assertRedirect()->assertSessionHasNoErrors();

    return DataImport::latest('id')->first();
}

test('sample exports import for every provider and format', function (string $provider, string $sample) {
    $import = upload($provider, $sample);
    $manifest = collect(json_decode(file_get_contents(sampleFile('manifest.json')), true)['files'])->firstWhere('file', $sample);

    expect($import->status)->toBe(ImportStatus::CompletedWithErrors)
        ->and($import->total_records)->toBe($manifest['records'])
        ->and($import->rejected_count)->toBe($manifest['invalid_records'])
        ->and($import->created_count)->toBe($manifest['records'] - $manifest['invalid_records'])
        ->and(Property::count())->toBe($import->created_count)
        ->and(Property::where('source_provider', $provider)->count())->toBe($import->created_count)
        ->and(Owner::count())->toBeGreaterThan(0)
        ->and($import->rows()->where('outcome', 'rejected')->whereNotNull('payload')->count())->toBe($import->rejected_count);
})->with([
    'EstateConnect JSON' => ['estateconnect', 'estateconnect/properties.json'],
    'EstateConnect CSV' => ['estateconnect', 'estateconnect/properties.csv'],
    'PropertyFlow JSON' => ['propertyflow', 'propertyflow/listings.json'],
    'PropertyFlow CSV' => ['propertyflow', 'propertyflow/listings.csv'],
    'RealtyBase JSON' => ['realtybase', 'realtybase/properties.json'],
    'RealtyBase CSV' => ['realtybase', 'realtybase/properties.csv'],
]);

test('JSON and CSV exports of the same data produce the same records', function (string $provider, string $base) {
    $json = upload($provider, "$provider/$base.json");
    $csv = upload($provider, "$provider/$base.csv");

    expect($csv->created_count)->toBe(0)
        ->and($csv->updated_count)->toBe(0)
        ->and($csv->unchanged_count)->toBe($json->created_count);
})->with([
    ['estateconnect', 'properties'],
    ['propertyflow', 'listings'],
    ['realtybase', 'properties'],
]);

test('re-importing updates records by external reference and records activity', function (string $provider, string $base) {
    upload($provider, "$provider/$base.json");
    $before = Property::count();

    $update = upload($provider, "$provider/$base-update.json");

    expect(Property::count())->toBe($before + $update->created_count)
        ->and($update->updated_count)->toBe(25)
        ->and($update->created_count)->toBe(10)
        ->and($update->rejected_count)->toBe(0);

    $activity = PropertyActivity::where('data_import_id', $update->id)->get();
    expect($activity)->not->toBeEmpty()
        ->and($activity->pluck('source')->unique()->values()->all())->toBe([$provider])
        ->and($activity->pluck('event_type')->map->value->intersect([ActivityType::AskingPriceChanged->value, ActivityType::StatusChanged->value]))->not->toBeEmpty();
})->with([
    ['estateconnect', 'properties'],
    ['propertyflow', 'listings'],
    ['realtybase', 'properties'],
]);

test('rejected records explain why', function () {
    $import = upload('estateconnect', 'estateconnect/properties.json');
    $errors = $import->rows()->where('outcome', 'rejected')->pluck('errors')->flatten()->implode(' | ');

    expect($errors)->toContain('postcode')
        ->toContain('LEGACY/0042')
        ->toContain('bedrooms')
        ->toContain('not-an-email');
});

test('the same external reference may exist for different providers and companies', function () {
    upload('estateconnect', 'estateconnect/properties.json');
    $count = Property::count();

    // Same file for a second company: no clash across tenants.
    $other = Company::factory()->create();
    test()->user = companyUser($other);
    $import = upload('estateconnect', 'estateconnect/properties.json');

    expect($import->created_count)->toBe($count)
        ->and(Property::withoutGlobalScopes()->count())->toBe($count * 2);
});

test('a file in the wrong provider\'s format is rejected', function () {
    $import = upload('estateconnect', 'realtybase/properties.csv');

    expect($import->status)->toBe(ImportStatus::Failed)
        ->and($import->error_message)->toContain('missing the required columns');
});

test('invalid JSON fails the import with a message', function () {
    $this->actingAs($this->user)->post(route('imports.store'), [
        'provider' => 'propertyflow',
        'file' => UploadedFile::fake()->createWithContent('broken.json', '{"data": [1, 2'),
    ]);

    $import = DataImport::sole();
    expect($import->status)->toBe(ImportStatus::Failed)->and($import->error_message)->not->toBeEmpty();
});

test('uploads are validated', function () {
    $this->actingAs($this->user)->post(route('imports.store'), [
        'provider' => 'nope',
        'file' => UploadedFile::fake()->create('photo.png', 10, 'image/png'),
    ])->assertSessionHasErrors(['provider', 'file']);

    expect(DataImport::count())->toBe(0);
});

test('overlap datasets describe the same addresses in each provider\'s format', function () {
    foreach (['estateconnect', 'propertyflow', 'realtybase'] as $provider) {
        upload($provider, "overlap/$provider.json");
    }

    $properties = Property::count();
    $addresses = Address::count();

    expect($properties)->toBeGreaterThan(0)
        ->and($addresses)->toBe(intdiv($properties, 3));
});
