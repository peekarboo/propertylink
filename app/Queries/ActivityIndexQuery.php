<?php

namespace App\Queries;

use App\Models\PropertyActivity;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\Request;

class ActivityIndexQuery
{
    public const FILTERS = ['event_type', 'source', 'from', 'to', 'property'];

    public static function build(Request $request, ?Builder $base = null): Builder
    {
        $query = ($base ?? PropertyActivity::query())
            ->with(['property.address', 'user'])
            ->when($request->query('event_type'), fn (Builder $q, $type) => $q->whereIn('event_type', (array) $type))
            ->when($request->query('source'), fn (Builder $q, $source) => $q->where('source', $source))
            ->when($request->query('from'), fn (Builder $q, $from) => $q->where('event_date', '>=', $from))
            ->when($request->query('to'), fn (Builder $q, $to) => $q->where('event_date', '<=', $to.' 23:59:59'))
            ->when($request->query('property'), fn (Builder $q, $id) => $q->whereHas('property', fn (Builder $p) => $p->where('public_id', $id)));

        return TableQuery::sort($query, $request, [
            'event_date' => 'event_date',
            'event_type' => 'event_type',
            'created_at' => 'created_at',
        ], 'event_date');
    }

    public static function filters(Request $request): array
    {
        return array_filter($request->only(self::FILTERS), fn ($v) => $v !== null && $v !== '');
    }
}
