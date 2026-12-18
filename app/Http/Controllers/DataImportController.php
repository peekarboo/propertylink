<?php

namespace App\Http\Controllers;

use App\Crm\CrmRegistry;
use App\Enums\CrmProvider;
use App\Http\Requests\ImportRequest;
use App\Http\Resources\DataImportResource;
use App\Http\Resources\DataImportRowResource;
use App\Models\DataImport;
use App\Queries\ImportIndexQuery;
use App\Queries\TableQuery;
use App\Services\Imports\ImportStarter;
use App\Support\Options;
use App\Support\SampleData;
use App\Support\Tenancy\TenantContext;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Inertia\Response;

class DataImportController extends Controller
{
    public function __construct(private ImportStarter $starter, private TenantContext $tenant) {}

    public function index(Request $request): Response
    {
        return Inertia::render('imports/Index', [
            'imports' => ImportIndexQuery::build($request)
                ->paginate(TableQuery::perPage($request))
                ->withQueryString()
                ->through(fn ($import) => DataImportResource::make($import)->resolve()),
            'filters' => ImportIndexQuery::filters($request),
            'sorting' => TableQuery::state($request, 'created_at'),
            'options' => Options::all(),
        ]);
    }

    public function create(CrmRegistry $registry): Response
    {
        return Inertia::render('imports/Create', [
            'providers' => $registry->describe(),
            'samples' => SampleData::catalogue(),
            'maxUploadKb' => (int) config('crm.upload_max_kb'),
        ]);
    }

    public function store(ImportRequest $request): RedirectResponse
    {
        $import = $this->starter->fromFile(
            $this->tenant->company(),
            $request->user(),
            CrmProvider::from($request->input('provider')),
            $request->file('file'),
            $request->sourceType(),
        );

        return redirect()->route('imports.show', $import)->with('success', 'The file was uploaded and the import has started.');
    }

    public function storeFromApi(Request $request): RedirectResponse
    {
        $import = $this->starter->fromApi($this->tenant->company(), $request->user());

        return redirect()->route('imports.show', $import)->with('success', 'The CRM API import has started.');
    }

    public function show(Request $request, DataImport $import): Response
    {
        $import->load(['user', 'crmConnection']);
        $outcome = $request->query('outcome');

        return Inertia::render('imports/Show', [
            'import' => DataImportResource::make($import)->resolve(),
            'rows' => $import->rows()
                ->with('property')
                ->when(in_array($outcome, ['created', 'updated', 'rejected'], true), fn ($q) => $q->where('outcome', $outcome))
                ->orderByRaw("case when outcome = 'rejected' then 0 else 1 end")
                ->orderBy('row_number')
                ->paginate(25)
                ->withQueryString()
                ->through(fn ($row) => DataImportRowResource::make($row)->resolve()),
            'outcome' => $outcome,
        ]);
    }
}
