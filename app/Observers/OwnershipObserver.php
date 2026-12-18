<?php

namespace App\Observers;

use App\Enums\ActivityType;
use App\Models\Ownership;
use App\Models\Property;
use App\Services\Activity\ActivityRecorder;

class OwnershipObserver
{
    public function __construct(private ActivityRecorder $recorder) {}

    public function created(Ownership $ownership): void
    {
        $this->recordRoles($ownership, vendor: $ownership->is_vendor, landlord: $ownership->is_landlord);
    }

    public function updated(Ownership $ownership): void
    {
        $this->recordRoles(
            $ownership,
            vendor: $ownership->wasChanged('is_vendor') && $ownership->is_vendor,
            landlord: $ownership->wasChanged('is_landlord') && $ownership->is_landlord,
        );
    }

    private function recordRoles(Ownership $ownership, bool $vendor, bool $landlord): void
    {
        if (! $vendor && ! $landlord) {
            return;
        }

        $property = Property::withoutGlobalScopes()->find($ownership->property_id);
        $owner = $ownership->owner()->withoutGlobalScopes()->first();

        if (! $property || ! $owner) {
            return;
        }

        $metadata = ['owner_id' => $owner->public_id, 'owner_name' => $owner->display_name];

        if ($vendor) {
            $this->recorder->record($property, ActivityType::VendorAssociated, $metadata, "{$owner->display_name} associated as vendor");
        }

        if ($landlord) {
            $this->recorder->record($property, ActivityType::LandlordAssociated, $metadata, "{$owner->display_name} associated as landlord");
        }
    }
}
