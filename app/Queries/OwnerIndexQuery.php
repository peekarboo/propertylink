<?php

namespace App\Queries;

use App\Models\Owner;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\Request;

class OwnerIndexQuery
{
    public const FILTERS = ['search', 'owner_type', 'source_provider', 'role'];

    /** @param  string|null  $role  force a role filter: vendor, landlord or both */
    public static function build(Request $request, ?string $role = null): Builder
    {
        $filters = static::filters($request);

        if ($role) {
            $filters['role'] = $role;
        }

        $query = Owner::query()
            ->withCount([
                'ownerships',
                'ownerships as vendor_count' => fn (Builder $q) => $q->where('is_vendor', true),
                'ownerships as landlord_count' => fn (Builder $q) => $q->where('is_landlord', true),
            ])
            ->filter($filters);

        return TableQuery::sort($query, $request, [
            'display_name' => 'display_name',
            'created_at' => 'created_at',
            'email' => 'email',
            'properties' => 'ownerships_count',
        ], 'display_name', 'asc');
    }

    public static function filters(Request $request): array
    {
        return array_filter($request->only(self::FILTERS), fn ($v) => $v !== null && $v !== '');
    }
}
