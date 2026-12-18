<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Http\Requests\OwnershipRequest;
use App\Http\Resources\OwnershipResource;
use App\Models\Owner;
use App\Models\Ownership;
use App\Models\Property;
use App\Queries\TableQuery;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;

class OwnershipController extends Controller
{
    public function index(Request $request): AnonymousResourceCollection
    {
        $query = Ownership::query()
            ->with(['owner', 'property.address'])
            ->when($request->query('property'), fn (Builder $q, $id) => $q->whereHas('property', fn ($p) => $p->where('public_id', $id)))
            ->when($request->query('owner'), fn (Builder $q, $id) => $q->whereHas('owner', fn ($o) => $o->where('public_id', $id)))
            ->when($request->query('role') === 'vendor', fn (Builder $q) => $q->where('is_vendor', true))
            ->when($request->query('role') === 'landlord', fn (Builder $q) => $q->where('is_landlord', true));

        return OwnershipResource::collection(
            TableQuery::sort($query, $request, ['created_at' => 'created_at'], 'created_at')
                ->paginate(TableQuery::perPage($request))->withQueryString()
        );
    }

    public function store(OwnershipRequest $request): JsonResponse
    {
        $data = $request->validated();

        $ownership = Ownership::create([
            'property_id' => Property::query()->where('public_id', $data['property_id'])->value('id'),
            'owner_id' => Owner::query()->where('public_id', $data['owner_id'])->value('id'),
            'is_vendor' => $request->boolean('is_vendor'),
            'is_landlord' => $request->boolean('is_landlord'),
            'is_primary_contact' => $request->boolean('is_primary_contact'),
            'ownership_share' => $data['ownership_share'] ?? null,
            'started_at' => $data['started_at'] ?? null,
            'ended_at' => $data['ended_at'] ?? null,
        ]);

        return OwnershipResource::make($ownership->load(['owner', 'property.address']))->response()->setStatusCode(201);
    }

    public function show(Ownership $ownership): OwnershipResource
    {
        return OwnershipResource::make($ownership->load(['owner', 'property.address']));
    }

    public function update(OwnershipRequest $request, Ownership $ownership): OwnershipResource
    {
        $ownership->update($request->validated());

        return OwnershipResource::make($ownership->load(['owner', 'property.address']));
    }

    public function destroy(Ownership $ownership): JsonResponse
    {
        $ownership->delete();

        return response()->json(null, 204);
    }
}
