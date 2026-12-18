<?php

namespace App\Http\Controllers;

use App\Enums\ActivityType;
use App\Http\Requests\PropertyActivityRequest;
use App\Http\Resources\PropertyActivityResource;
use App\Models\Property;
use App\Queries\ActivityIndexQuery;
use App\Queries\TableQuery;
use App\Services\Activity\ActivityRecorder;
use App\Support\Options;
use Carbon\CarbonImmutable;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Inertia\Response;

class PropertyActivityController extends Controller
{
    public function index(Request $request): Response
    {
        return Inertia::render('activity/Index', [
            'activities' => ActivityIndexQuery::build($request)
                ->paginate(TableQuery::perPage($request))
                ->withQueryString()
                ->through(fn ($a) => PropertyActivityResource::make($a)->resolve()),
            'filters' => ActivityIndexQuery::filters($request),
            'sorting' => TableQuery::state($request, 'event_date'),
            'options' => Options::all(),
        ]);
    }

    public function store(PropertyActivityRequest $request, Property $property, ActivityRecorder $recorder): RedirectResponse
    {
        $recorder->record(
            $property,
            ActivityType::from($request->input('event_type')),
            (array) $request->input('metadata', []),
            $request->input('description'),
            $request->filled('event_date') ? CarbonImmutable::parse($request->input('event_date')) : null,
        );

        return back()->with('success', 'The activity was recorded.');
    }
}
