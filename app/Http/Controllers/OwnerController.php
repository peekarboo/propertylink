<?php

namespace App\Http\Controllers;

use App\Http\Requests\OwnerRequest;
use App\Http\Resources\OwnerResource;
use App\Http\Resources\OwnershipResource;
use App\Models\Owner;
use App\Queries\OwnerIndexQuery;
use App\Queries\TableQuery;
use App\Support\Options;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Inertia\Response;

class OwnerController extends Controller
{
    public function index(Request $request): Response
    {
        return $this->listing($request, null, 'owners/Index');
    }

    public function vendors(Request $request): Response
    {
        return $this->listing($request, 'vendor', 'owners/Index');
    }

    public function landlords(Request $request): Response
    {
        return $this->listing($request, 'landlord', 'owners/Index');
    }

    private function listing(Request $request, ?string $role, string $page): Response
    {
        return Inertia::render($page, [
            'owners' => OwnerIndexQuery::build($request, $role)
                ->paginate(TableQuery::perPage($request))
                ->withQueryString()
                ->through(fn ($owner) => OwnerResource::make($owner)->resolve()),
            'filters' => OwnerIndexQuery::filters($request),
            'sorting' => TableQuery::state($request, 'display_name', 'asc'),
            'role' => $role,
            'options' => Options::all(),
        ]);
    }

    public function create(): Response
    {
        return Inertia::render('owners/Form', ['owner' => null, 'options' => Options::all()]);
    }

    public function store(OwnerRequest $request): RedirectResponse
    {
        $owner = Owner::create($request->validated());

        return redirect()->route('owners.show', $owner)->with('success', "{$owner->display_name} was created.");
    }

    public function show(Owner $owner): Response
    {
        $ownerships = $owner->ownerships()
            ->with(['property.address'])
            ->latest()
            ->get();

        return Inertia::render('owners/Show', [
            'owner' => OwnerResource::make($owner)->resolve(),
            'ownerships' => $ownerships->map(fn ($o) => OwnershipResource::make($o)->resolve()),
            'roleSummary' => [
                'vendor' => $ownerships->where('is_vendor', true)->count(),
                'landlord' => $ownerships->where('is_landlord', true)->count(),
            ],
        ]);
    }

    public function edit(Owner $owner): Response
    {
        return Inertia::render('owners/Form', ['owner' => OwnerResource::make($owner)->resolve(), 'options' => Options::all()]);
    }

    public function update(OwnerRequest $request, Owner $owner): RedirectResponse
    {
        $owner->update($request->validated());

        return redirect()->route('owners.show', $owner)->with('success', 'Owner details were saved.');
    }
}
