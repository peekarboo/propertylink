<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Http\Requests\AddressRequest;
use App\Http\Resources\AddressResource;
use App\Models\Address;
use App\Queries\AddressIndexQuery;
use App\Queries\TableQuery;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;

class AddressController extends Controller
{
    public function index(Request $request): AnonymousResourceCollection
    {
        return AddressResource::collection(
            AddressIndexQuery::build($request)->paginate(TableQuery::perPage($request))->withQueryString()
        );
    }

    public function store(AddressRequest $request): JsonResponse
    {
        return AddressResource::make(Address::create($request->validated()))->response()->setStatusCode(201);
    }

    public function show(Address $address): AddressResource
    {
        return AddressResource::make($address->load('properties')->loadCount('properties'));
    }

    public function update(AddressRequest $request, Address $address): AddressResource
    {
        $address->update($request->validated());

        return AddressResource::make($address);
    }
}
