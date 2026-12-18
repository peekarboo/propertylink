<?php

namespace App\Http\Controllers;

use App\Http\Requests\AddressRequest;
use App\Http\Resources\AddressResource;
use App\Http\Resources\PropertyResource;
use App\Models\Address;
use App\Queries\AddressIndexQuery;
use App\Queries\TableQuery;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Inertia\Response;

class AddressController extends Controller
{
    public function index(Request $request): Response
    {
        return Inertia::render('addresses/Index', [
            'addresses' => AddressIndexQuery::build($request)
                ->paginate(TableQuery::perPage($request))
                ->withQueryString()
                ->through(fn ($address) => AddressResource::make($address)->resolve()),
            'filters' => AddressIndexQuery::filters($request),
            'sorting' => TableQuery::state($request, 'postcode', 'asc'),
            'towns' => Address::query()->whereNotNull('town')->distinct()->orderBy('town')->pluck('town'),
        ]);
    }

    public function create(): Response
    {
        return Inertia::render('addresses/Form', ['address' => null]);
    }

    public function store(AddressRequest $request): RedirectResponse
    {
        $address = Address::create($request->validated());

        return redirect()->route('addresses.show', $address)->with('success', 'The address was created.');
    }

    public function show(Address $address): Response
    {
        return Inertia::render('addresses/Show', [
            'address' => AddressResource::make($address)->resolve(),
            'listings' => $address->properties()
                ->withCount('ownerships')
                ->orderByDesc('created_at')
                ->get()
                ->map(fn ($p) => PropertyResource::make($p)->resolve()),
        ]);
    }

    public function edit(Address $address): Response
    {
        return Inertia::render('addresses/Form', ['address' => AddressResource::make($address)->resolve()]);
    }

    public function update(AddressRequest $request, Address $address): RedirectResponse
    {
        $address->update($request->validated());

        return redirect()->route('addresses.show', $address)->with('success', 'The address was updated.');
    }

    /** Address search used by the property form. */
    public function options(Request $request): JsonResponse
    {
        return response()->json([
            'data' => Address::query()
                ->search($request->query('search'))
                ->orderBy('postcode_normalised')
                ->limit(15)
                ->get()
                ->map(fn ($a) => ['id' => $a->public_id, 'single_line' => $a->single_line, 'uprn' => $a->uprn]),
        ]);
    }
}
