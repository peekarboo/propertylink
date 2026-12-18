<?php

namespace App\Http\Controllers;

use App\Http\Requests\OwnershipRequest;
use App\Models\Owner;
use App\Models\Ownership;
use App\Models\Property;
use Illuminate\Http\RedirectResponse;

class OwnershipController extends Controller
{
    public function store(OwnershipRequest $request): RedirectResponse
    {
        $data = $request->validated();
        $property = Property::query()->where('public_id', $data['property_id'])->firstOrFail();
        $owner = Owner::query()->where('public_id', $data['owner_id'])->firstOrFail();

        Ownership::create([
            'property_id' => $property->id,
            'owner_id' => $owner->id,
            'is_vendor' => $request->boolean('is_vendor'),
            'is_landlord' => $request->boolean('is_landlord'),
            'is_primary_contact' => $request->boolean('is_primary_contact'),
            'ownership_share' => $data['ownership_share'] ?? null,
            'started_at' => $data['started_at'] ?? null,
            'ended_at' => $data['ended_at'] ?? null,
        ]);

        return back()->with('success', "{$owner->display_name} was associated with the property.");
    }

    public function update(OwnershipRequest $request, Ownership $ownership): RedirectResponse
    {
        $ownership->update($request->validated());

        return back()->with('success', 'The ownership roles were updated.');
    }

    public function destroy(Ownership $ownership): RedirectResponse
    {
        $ownership->delete();

        return back()->with('success', 'The owner was removed from the property.');
    }
}
