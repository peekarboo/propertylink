<?php

namespace App\Queries;

use App\Models\DataImport;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\Request;

class ImportIndexQuery
{
    public static function build(Request $request): Builder
    {
        $query = DataImport::query()
            ->with(['user', 'crmConnection'])
            ->when($request->query('provider'), fn (Builder $q, $p) => $q->where('provider', $p))
            ->when($request->query('source_type'), fn (Builder $q, $t) => $q->where('source_type', $t))
            ->when($request->query('status'), fn (Builder $q, $s) => $q->where('status', $s))
            ->when($request->query('search'), fn (Builder $q, $s) => $q->where('original_filename', 'like', '%'.$s.'%'));

        return TableQuery::sort($query, $request, [
            'created_at' => 'created_at',
            'total_records' => 'total_records',
            'rejected_count' => 'rejected_count',
        ], 'created_at');
    }

    public static function filters(Request $request): array
    {
        return array_filter($request->only(['provider', 'source_type', 'status', 'search']), fn ($v) => $v !== null && $v !== '');
    }
}
