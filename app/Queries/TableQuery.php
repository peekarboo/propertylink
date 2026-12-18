<?php

namespace App\Queries;

use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\Request;

/**
 * Shared sorting and pagination handling for data tables and API listings.
 * Only whitelisted sort keys are ever applied.
 */
class TableQuery
{
    public const PER_PAGE_OPTIONS = [10, 25, 50, 100];

    /**
     * @param  array<string, mixed>  $sortable  sort key => column name, subquery, or closure(Builder, direction)
     */
    public static function sort(Builder $query, Request $request, array $sortable, string $defaultKey, string $defaultDirection = 'desc'): Builder
    {
        $key = (string) $request->query('sort', $defaultKey);
        $direction = strtolower((string) $request->query('direction', $defaultDirection)) === 'asc' ? 'asc' : 'desc';

        if (! array_key_exists($key, $sortable)) {
            $key = $defaultKey;
            $direction = $defaultDirection;
        }

        $column = $sortable[$key];

        $column instanceof \Closure ? $column($query, $direction) : $query->orderBy($column, $direction);

        // Stable ordering for pagination.
        return $query->orderBy($query->getModel()->qualifyColumn('id'), $direction);
    }

    public static function perPage(Request $request, int $default = 25): int
    {
        // The UI offers PER_PAGE_OPTIONS; API clients may ask for any size up to the largest.
        $perPage = (int) $request->query('per_page', $default);

        return $perPage >= 1 && $perPage <= max(self::PER_PAGE_OPTIONS) ? $perPage : $default;
    }

    /** The current sort state, echoed back to the UI. */
    public static function state(Request $request, string $defaultKey, string $defaultDirection = 'desc'): array
    {
        return [
            'sort' => $request->query('sort', $defaultKey),
            'direction' => $request->query('direction', $defaultDirection),
            'per_page' => self::perPage($request),
        ];
    }
}
