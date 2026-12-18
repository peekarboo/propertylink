<?php

namespace App\Http\Controllers\Simulator;

use App\Crm\CrmRegistry;
use App\Crm\Simulator\SimulatedDataset;
use App\Enums\CrmProvider;
use App\Http\Controllers\Controller;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * Local stand-ins for the three fictional CRM APIs, so API imports can be exercised
 * without any external service. Each provider authenticates and pages differently.
 */
class SimulatedCrmController extends Controller
{
    public function __construct(private CrmRegistry $registry, private SimulatedDataset $dataset) {}

    public function estateConnect(Request $request): JsonResponse
    {
        return $this->serve(CrmProvider::EstateConnect, $request);
    }

    public function propertyFlow(Request $request): JsonResponse
    {
        return $this->serve(CrmProvider::PropertyFlow, $request);
    }

    public function realtyBase(Request $request): JsonResponse
    {
        return $this->serve(CrmProvider::RealtyBase, $request);
    }

    private function serve(CrmProvider $provider, Request $request): JsonResponse
    {
        abort_unless(config('crm.simulator.enabled'), 404);

        $simulator = $this->registry->simulator($provider);
        $account = $simulator->authenticate($request);

        if ($account === null) {
            return response()->json(['error' => 'unauthorized', 'message' => 'Invalid or missing credentials.'], 401);
        }

        return response()->json($simulator->page($request, $this->dataset->forAccount($provider, $account)));
    }
}
