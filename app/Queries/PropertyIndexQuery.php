<?php

namespace App\Queries;

use App\Models\Address;
use App\Models\Property;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\Request;

class PropertyIndexQuery
{
    public const FILTERS = ['search', 'status', 'property_type', 'tenure', 'source_provider', 'market', 'min_bedrooms', 'max_bedrooms', 'min_price', 'max_price', 'address'];

    public static function build(Request $request): Builder
    {
        $query = Property::query()
            ->with('address')
            ->withCount('ownerships')
            ->filter(static::filters($request));

        return TableQuery::sort($query, $request, [
            'created_at' => 'properties.created_at',
            'updated_at' => 'properties.updated_at',
            'asking_price' => 'properties.asking_price',
            'rental_price' => 'properties.rental_price',
            'bedrooms' => 'properties.bedrooms',
            'status' => 'properties.status',
            'external_reference' => 'properties.external_reference',
            'postcode' => Address::select('postcode_normalised')->whereColumn('addresses.id', 'properties.address_id'),
            'town' => Address::select('town')->whereColumn('addresses.id', 'properties.address_id'),
        ], 'created_at');
    }

    /** @return array<string, mixed> */
    public static function filters(Request $request): array
    {
        return array_filter($request->only(self::FILTERS), fn ($v) => $v !== null && $v !== '' && $v !== []);
    }
}
