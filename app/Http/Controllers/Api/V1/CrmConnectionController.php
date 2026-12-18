<?php

namespace App\Http\Controllers\Api\V1;

use App\Actions\TestCrmConnection;
use App\Crm\CrmRegistry;
use App\Http\Controllers\Controller;
use App\Http\Requests\CrmConnectionRequest;
use App\Http\Resources\CrmConnectionResource;
use App\Models\CrmConnection;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;
use Illuminate\Support\Facades\Gate;

class CrmConnectionController extends Controller
{
    public function providers(CrmRegistry $registry): JsonResponse
    {
        return response()->json(['data' => $registry->describe()]);
    }

    public function index(): AnonymousResourceCollection
    {
        return CrmConnectionResource::collection(
            CrmConnection::query()->withCount('imports')->orderByDesc('is_active')->latest()->get()
        );
    }

    public function store(CrmConnectionRequest $request): JsonResponse
    {
        $connection = CrmConnection::create([
            ...$request->safe()->only(['provider', 'name', 'base_url', 'account_reference']),
            'credentials' => $request->credentials(),
        ]);

        if ($request->boolean('activate')) {
            $connection->activate();
        }

        return CrmConnectionResource::make($connection->refresh())->response()->setStatusCode(201);
    }

    public function show(CrmConnection $connection): CrmConnectionResource
    {
        return CrmConnectionResource::make($connection->loadCount('imports'));
    }

    public function update(CrmConnectionRequest $request, CrmConnection $connection): CrmConnectionResource
    {
        $connection->fill($request->safe()->only(['provider', 'name', 'base_url', 'account_reference']));
        $connection->credentials = $request->credentials();
        $connection->save();

        if ($request->has('activate')) {
            $request->boolean('activate') ? $connection->activate() : $connection->deactivate();
        }

        return CrmConnectionResource::make($connection->refresh());
    }

    public function activate(CrmConnection $connection): CrmConnectionResource
    {
        Gate::authorize('manage-connections');
        $connection->activate();

        return CrmConnectionResource::make($connection->refresh());
    }

    public function test(CrmConnection $connection, TestCrmConnection $tester): JsonResponse
    {
        Gate::authorize('manage-connections');
        $result = $tester->handle($connection);

        return response()->json(['data' => [
            'successful' => $result->successful,
            'message' => $result->message,
            'available_records' => $result->availableRecords,
        ]], $result->successful ? 200 : 422);
    }

    public function destroy(CrmConnection $connection): JsonResponse
    {
        Gate::authorize('manage-connections');
        $connection->delete();

        return response()->json(null, 204);
    }
}
