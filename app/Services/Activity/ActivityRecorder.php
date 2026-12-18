<?php

namespace App\Services\Activity;

use App\Enums\ActivityType;
use App\Enums\PropertyStatus;
use App\Models\Property;
use App\Models\PropertyActivity;
use Carbon\CarbonInterface;

class ActivityRecorder
{
    public function __construct(private ActivitySource $source) {}

    public function record(
        Property $property,
        ActivityType $type,
        array $metadata = [],
        ?string $description = null,
        ?CarbonInterface $eventDate = null,
    ): PropertyActivity {
        return PropertyActivity::withoutGlobalScopes()->create([
            'company_id' => $property->company_id,
            'property_id' => $property->getKey(),
            'crm_connection_id' => $this->source->crmConnectionId,
            'data_import_id' => $this->source->dataImportId,
            'user_id' => $this->source->userId ?? auth()->id(),
            'event_type' => $type,
            'event_date' => $eventDate ?? $this->source->eventDate ?? now(),
            'source' => $this->source->source,
            'description' => $description ?? $type->label(),
            'metadata' => $metadata ?: null,
        ]);
    }

    /**
     * The milestone activity (if any) implied by a property entering a status.
     */
    public static function milestoneFor(PropertyStatus $status): ?ActivityType
    {
        return match ($status) {
            PropertyStatus::ForSale => ActivityType::ListedForSale,
            PropertyStatus::ToLet => ActivityType::ListedForRent,
            PropertyStatus::Sold => ActivityType::Sold,
            PropertyStatus::Let => ActivityType::Let,
            PropertyStatus::Withdrawn => ActivityType::Withdrawn,
            default => null,
        };
    }
}
