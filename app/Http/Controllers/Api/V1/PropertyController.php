<?php

namespace App\Http\Controllers\Api\V1;

use App\Actions\SaveProperty;
use App\Http\Controllers\Controller;
use App\Http\Requests\PropertyRequest;
use App\Http\Resources\OwnershipResource;
use App\Http\Resources\PropertyResource;
use App\Models\Property;
use App\Queries\PropertyIndexQuery;
use App\Queries\TableQuery;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;

class PropertyController extends Controller
{
    public function index(Request $request): AnonymousResourceCollection
    {
        return PropertyResource::collection(
            PropertyIndexQuery::build($request)->paginate(TableQuery::perPage($request))->withQueryString()
        );
    }

    public function store(PropertyRequest $request, SaveProperty $action): JsonResponse
    {
        return PropertyResource::make($action->handle($request->validated()))->response()->setStatusCode(201);
    }

    public function show(Property $property): PropertyResource
    {
        return PropertyResource::make($property->load(['address', 'ownerships.owner', 'crmConnection', 'sourceImport']));
    }

    public function update(PropertyRequest $request, Property $property, SaveProperty $action): PropertyResource
    {
        return PropertyResource::make($action->handle($request->validated(), $property)->load('ownerships.owner'));
    }

    public function owners(Property $property): AnonymousResourceCollection
    {
        return OwnershipResource::collection($property->ownerships()->with('owner')->get());
    }
}
