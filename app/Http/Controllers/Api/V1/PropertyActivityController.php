<?php

namespace App\Http\Controllers\Api\V1;

use App\Enums\ActivityType;
use App\Http\Controllers\Controller;
use App\Http\Requests\PropertyActivityRequest;
use App\Http\Resources\PropertyActivityResource;
use App\Models\Property;
use App\Queries\ActivityIndexQuery;
use App\Queries\TableQuery;
use App\Services\Activity\ActivityRecorder;
use Carbon\CarbonImmutable;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;

class PropertyActivityController extends Controller
{
    public function index(Request $request): AnonymousResourceCollection
    {
        return PropertyActivityResource::collection(
            ActivityIndexQuery::build($request)->paginate(TableQuery::perPage($request))->withQueryString()
        );
    }

    /** Chronological timeline for one property. */
    public function forProperty(Request $request, Property $property): AnonymousResourceCollection
    {
        return PropertyActivityResource::collection(
            ActivityIndexQuery::build($request, $property->activities()->getQuery())
                ->paginate(TableQuery::perPage($request, 50))->withQueryString()
        );
    }

    public function store(PropertyActivityRequest $request, Property $property, ActivityRecorder $recorder): JsonResponse
    {
        $activity = $recorder->record(
            $property,
            ActivityType::from($request->input('event_type')),
            (array) $request->input('metadata', []),
            $request->input('description'),
            $request->filled('event_date') ? CarbonImmutable::parse($request->input('event_date')) : null,
        );

        return PropertyActivityResource::make($activity)->response()->setStatusCode(201);
    }
}
