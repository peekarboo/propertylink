<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Http\Requests\OwnerRequest;
use App\Http\Resources\OwnerResource;
use App\Http\Resources\OwnershipResource;
use App\Models\Owner;
use App\Queries\OwnerIndexQuery;
use App\Queries\TableQuery;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;

class OwnerController extends Controller
{
    public function index(Request $request): AnonymousResourceCollection
    {
        return $this->listing($request, null);
    }

    public function vendors(Request $request): AnonymousResourceCollection
    {
        return $this->listing($request, 'vendor');
    }

    public function landlords(Request $request): AnonymousResourceCollection
    {
        return $this->listing($request, 'landlord');
    }

    private function listing(Request $request, ?string $role): AnonymousResourceCollection
    {
        return OwnerResource::collection(
            OwnerIndexQuery::build($request, $role)->paginate(TableQuery::perPage($request))->withQueryString()
        );
    }

    public function store(OwnerRequest $request): JsonResponse
    {
        return OwnerResource::make(Owner::create($request->validated()))->response()->setStatusCode(201);
    }

    public function show(Owner $owner): OwnerResource
    {
        return OwnerResource::make($owner->load('ownerships.property.address'));
    }

    public function update(OwnerRequest $request, Owner $owner): OwnerResource
    {
        $owner->update($request->validated());

        return OwnerResource::make($owner);
    }

    /** The owner's properties together with their role for each one. */
    public function properties(Owner $owner): AnonymousResourceCollection
    {
        return OwnershipResource::collection($owner->ownerships()->with('property.address')->get());
    }
}
