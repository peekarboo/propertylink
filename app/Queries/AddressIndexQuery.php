<?php

namespace App\Queries;

use App\Models\Address;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\Request;

class AddressIndexQuery
{
    public static function build(Request $request): Builder
    {
        $query = Address::query()
            ->withCount('properties')
            ->search($request->query('search'))
            ->when($request->query('town'), fn (Builder $q, $town) => $q->where('town', $town))
            ->when($request->query('has_uprn') === 'yes', fn (Builder $q) => $q->whereNotNull('uprn'))
            ->when($request->query('has_uprn') === 'no', fn (Builder $q) => $q->whereNull('uprn'))
            ->when($request->query('listings') === 'multiple', fn (Builder $q) => $q->has('properties', '>', 1));

        return TableQuery::sort($query, $request, [
            'postcode' => 'postcode_normalised',
            'town' => 'town',
            'street' => 'street',
            'listings' => 'properties_count',
            'created_at' => 'created_at',
        ], 'postcode', 'asc');
    }

    public static function filters(Request $request): array
    {
        return array_filter($request->only(['search', 'town', 'has_uprn', 'listings']), fn ($v) => $v !== null && $v !== '');
    }
}
