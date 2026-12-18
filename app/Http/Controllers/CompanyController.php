<?php

namespace App\Http\Controllers;

use App\Http\Middleware\ResolveTenant;
use App\Http\Requests\CompanyRequest;
use App\Http\Resources\CompanyResource;
use App\Http\Resources\CrmConnectionResource;
use App\Models\Company;
use App\Queries\TableQuery;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Str;
use Inertia\Inertia;
use Inertia\Response;

class CompanyController extends Controller
{
    public function index(Request $request): Response
    {
        $user = $request->user();

        $companies = Company::query()
            ->withCount(['users', 'properties', 'owners'])
            ->with('activeCrmConnection')
            ->when(! $user->isPlatformAdmin(), fn ($q) => $q->whereKey($user->company_id))
            ->when($request->query('search'), fn ($q, $s) => $q->where(fn ($q) => $q->where('name', 'like', "%{$s}%")->orWhere('email', 'like', "%{$s}%")->orWhere('town', 'like', "%{$s}%")))
            ->when($request->query('status'), fn ($q, $s) => $q->where('is_active', $s === 'active'));

        $companies = TableQuery::sort($companies, $request, [
            'name' => 'name',
            'created_at' => 'created_at',
            'properties' => 'properties_count',
        ], 'name', 'asc')
            ->paginate(TableQuery::perPage($request))
            ->withQueryString()
            ->through(fn ($company) => CompanyResource::make($company)->resolve());

        return Inertia::render('companies/Index', [
            'companies' => $companies,
            'filters' => array_filter($request->only(['search', 'status'])),
            'sorting' => TableQuery::state($request, 'name', 'asc'),
            'canCreate' => Gate::allows('manage-companies'),
        ]);
    }

    public function create(): Response
    {
        Gate::authorize('manage-companies');

        return Inertia::render('companies/Form', ['company' => null]);
    }

    public function store(CompanyRequest $request): RedirectResponse
    {
        $company = Company::create($request->validated() + ['slug' => $this->uniqueSlug($request->input('name'))]);

        return redirect()->route('companies.show', $company)->with('success', "{$company->name} was created.");
    }

    public function show(Company $company): Response
    {
        Gate::authorize('view-company', $company);

        $company->loadCount(['users', 'properties', 'owners'])->load('activeCrmConnection');

        return Inertia::render('companies/Show', [
            'company' => CompanyResource::make($company)->resolve(),
            'connections' => $company->crmConnections()->latest()->get()->map(fn ($c) => CrmConnectionResource::make($c)->resolve()),
            'users' => $company->users()->orderBy('name')->get(['id', 'name', 'email', 'role'])->map(fn ($u) => [
                'id' => $u->id, 'name' => $u->name, 'email' => $u->email, 'role' => $u->role?->label(),
            ]),
            'canUpdate' => Gate::allows('update-company', $company),
            'canSwitch' => request()->user()->isPlatformAdmin(),
        ]);
    }

    public function edit(Company $company): Response
    {
        Gate::authorize('update-company', $company);

        return Inertia::render('companies/Form', ['company' => CompanyResource::make($company)->resolve()]);
    }

    public function update(CompanyRequest $request, Company $company): RedirectResponse
    {
        $company->update($request->validated());

        return redirect()->route('companies.show', $company)->with('success', 'Company details were saved.');
    }

    /** Platform administrators choose which company they are acting for. */
    public function switch(Request $request, Company $company): RedirectResponse
    {
        Gate::authorize('manage-companies');

        $request->session()->put(ResolveTenant::SESSION_KEY, $company->id);

        $target = $request->input('redirect') === 'connections' ? route('crm-connections.index') : route('dashboard');

        return redirect($target)->with('success', "You are now working in {$company->name}.");
    }

    private function uniqueSlug(string $name): string
    {
        $base = Str::slug($name) ?: 'company';
        $slug = $base;
        $i = 2;

        while (Company::query()->where('slug', $slug)->exists()) {
            $slug = $base.'-'.$i++;
        }

        return $slug;
    }
}
