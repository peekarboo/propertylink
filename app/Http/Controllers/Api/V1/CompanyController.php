<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Http\Requests\CompanyRequest;
use App\Http\Resources\CompanyResource;
use App\Models\Company;
use App\Queries\TableQuery;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Str;

class CompanyController extends Controller
{
    public function index(Request $request): AnonymousResourceCollection
    {
        $user = $request->user();

        $query = Company::query()
            ->with('activeCrmConnection')
            ->withCount(['properties', 'owners'])
            ->when(! $user->isPlatformAdmin(), fn ($q) => $q->whereKey($user->company_id))
            ->when($request->query('search'), fn ($q, $s) => $q->where('name', 'like', "%{$s}%"));

        return CompanyResource::collection(
            TableQuery::sort($query, $request, ['name' => 'name', 'created_at' => 'created_at'], 'name', 'asc')
                ->paginate(TableQuery::perPage($request))->withQueryString()
        );
    }

    public function store(CompanyRequest $request): CompanyResource
    {
        $slug = Str::slug($request->input('name')) ?: 'company';
        $base = $slug;
        $i = 2;

        while (Company::query()->where('slug', $slug)->exists()) {
            $slug = $base.'-'.$i++;
        }

        return CompanyResource::make(Company::create($request->validated() + ['slug' => $slug]));
    }

    public function show(Company $company): CompanyResource
    {
        Gate::authorize('view-company', $company);

        return CompanyResource::make($company->load('activeCrmConnection')->loadCount(['properties', 'owners', 'users']));
    }

    public function update(CompanyRequest $request, Company $company): CompanyResource
    {
        $company->update($request->validated());

        return CompanyResource::make($company);
    }
}
