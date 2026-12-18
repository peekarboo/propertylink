<?php

namespace App\Observers;

use App\Enums\ActivityType;
use App\Enums\PropertyStatus;
use App\Models\Property;
use App\Services\Activity\ActivityRecorder;

class PropertyObserver
{
    public function __construct(private ActivityRecorder $recorder) {}

    public function created(Property $property): void
    {
        $this->recorder->record($property, ActivityType::PropertyCreated, array_filter([
            'external_reference' => $property->external_reference,
            'status' => $property->status?->value,
            'asking_price' => $property->asking_price,
            'rental_price' => $property->rental_price,
        ], fn ($v) => $v !== null));

        $this->recordMilestone($property, $property->status);
    }

    public function updated(Property $property): void
    {
        if ($property->wasChanged('asking_price')) {
            $this->recorder->record($property, ActivityType::AskingPriceChanged, [
                'from' => $property->getOriginal('asking_price'),
                'to' => $property->asking_price,
            ]);
        }

        if ($property->wasChanged('status')) {
            /** @var PropertyStatus|null $from */
            $from = $property->getOriginal('status');

            $this->recorder->record($property, ActivityType::StatusChanged, [
                'from' => $from?->value,
                'to' => $property->status->value,
            ], sprintf('Status changed from %s to %s', $from?->label() ?? 'none', $property->status->label()));

            $this->recordMilestone($property, $property->status);
        }
    }

    private function recordMilestone(Property $property, ?PropertyStatus $status): void
    {
        if ($status && $milestone = ActivityRecorder::milestoneFor($status)) {
            $this->recorder->record($property, $milestone, array_filter([
                'asking_price' => $milestone === ActivityType::ListedForSale ? $property->asking_price : null,
                'rental_price' => $milestone === ActivityType::ListedForRent ? $property->rental_price : null,
            ]));
        }
    }
}
