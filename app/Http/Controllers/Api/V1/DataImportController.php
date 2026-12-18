<?php

namespace App\Http\Controllers\Api\V1;

use App\Enums\CrmProvider;
use App\Http\Controllers\Controller;
use App\Http\Requests\ImportRequest;
use App\Http\Resources\DataImportResource;
use App\Http\Resources\DataImportRowResource;
use App\Models\DataImport;
use App\Queries\ImportIndexQuery;
use App\Queries\TableQuery;
use App\Services\Imports\ImportStarter;
use App\Support\Tenancy\TenantContext;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;

class DataImportController extends Controller
{
    public function __construct(private ImportStarter $starter, private TenantContext $tenant) {}

    public function index(Request $request): AnonymousResourceCollection
    {
        return DataImportResource::collection(
            ImportIndexQuery::build($request)->paginate(TableQuery::perPage($request))->withQueryString()
        );
    }

    public function store(ImportRequest $request): JsonResponse
    {
        $import = $this->starter->fromFile(
            $this->tenant->company(),
            $request->user(),
            CrmProvider::from($request->input('provider')),
            $request->file('file'),
            $request->sourceType(),
        );

        return DataImportResource::make($import)->response()->setStatusCode(202);
    }

    public function storeFromApi(Request $request): JsonResponse
    {
        $import = $this->starter->fromApi($this->tenant->company(), $request->user());

        return DataImportResource::make($import)->response()->setStatusCode(202);
    }

    public function show(DataImport $import): DataImportResource
    {
        return DataImportResource::make($import->load(['user', 'crmConnection']));
    }

    public function rows(Request $request, DataImport $import): AnonymousResourceCollection
    {
        $request->validate(['outcome' => ['nullable', 'in:created,updated,rejected']]);

        return DataImportRowResource::collection(
            $import->rows()
                ->with('property')
                ->when($request->query('outcome'), fn ($q, $o) => $q->where('outcome', $o))
                ->orderBy('row_number')
                ->paginate(TableQuery::perPage($request, 50))
                ->withQueryString()
        );
    }
}
