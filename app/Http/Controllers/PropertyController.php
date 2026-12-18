<?php

namespace App\Http\Controllers;

use App\Actions\SaveProperty;
use App\Http\Requests\PropertyRequest;
use App\Http\Resources\AddressResource;
use App\Http\Resources\OwnerResource;
use App\Http\Resources\PropertyActivityResource;
use App\Http\Resources\PropertyResource;
use App\Models\Address;
use App\Models\Owner;
use App\Models\Property;
use App\Queries\PropertyIndexQuery;
use App\Queries\TableQuery;
use App\Support\Options;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Inertia\Response;

class PropertyController extends Controller
{
    public function index(Request $request): Response
    {
        $properties = PropertyIndexQuery::build($request)
            ->paginate(TableQuery::perPage($request))
            ->withQueryString()
            ->through(fn ($property) => PropertyResource::make($property)->resolve());

        return Inertia::render('properties/Index', [
            'properties' => $properties,
            'filters' => PropertyIndexQuery::filters($request),
            'sorting' => TableQuery::state($request, 'created_at'),
            'options' => Options::all(),
        ]);
    }

    public function create(Request $request): Response
    {
        $address = $request->query('address')
            ? Address::query()->where('public_id', $request->query('address'))->first()
            : null;

        return Inertia::render('properties/Form', [
            'property' => null,
            'address' => $address ? AddressResource::make($address)->resolve() : null,
            'options' => Options::all(),
        ]);
    }

    public function store(PropertyRequest $request, SaveProperty $action): RedirectResponse
    {
        $property = $action->handle($request->validated());

        return redirect()->route('properties.show', $property)->with('success', 'The property was created.');
    }

    public function show(Property $property): Response
    {
        $property->load(['address', 'ownerships.owner', 'crmConnection', 'sourceImport']);

        return Inertia::render('properties/Show', [
            'property' => PropertyResource::make($property)->resolve(),
            'activities' => $property->activities()
                ->with('user')
                ->orderByDesc('event_date')
                ->orderByDesc('id')
                ->limit(200)
                ->get()
                ->map(fn ($a) => PropertyActivityResource::make($a)->resolve()),
            'otherListings' => $property->address->properties()
                ->whereKeyNot($property->getKey())
                ->latest()
                ->get()
                ->map(fn ($p) => PropertyResource::make($p)->resolve()),
            'sourceData' => $property->source_data,
            'options' => Options::all(),
        ]);
    }

    public function edit(Property $property): Response
    {
        $property->load('address');

        return Inertia::render('properties/Form', [
            'property' => PropertyResource::make($property)->resolve(),
            'address' => AddressResource::make($property->address)->resolve(),
            'options' => Options::all(),
        ]);
    }

    public function update(PropertyRequest $request, Property $property, SaveProperty $action): RedirectResponse
    {
        $action->handle($request->validated(), $property);

        return redirect()->route('properties.show', $property)->with('success', 'The property was updated.');
    }

    /** Owner search used by the "associate owner" dialog. */
    public function ownerOptions(Request $request): JsonResponse
    {
        $owners = Owner::query()
            ->search($request->query('search'))
            ->orderBy('display_name')
            ->limit(15)
            ->get()
            ->map(fn ($owner) => OwnerResource::make($owner)->resolve());

        return response()->json(['data' => $owners]);
    }
}
