<?php

namespace App\Support;

use App\Enums\ActivityType;
use App\Enums\CrmProvider;
use App\Enums\ImportSourceType;
use App\Enums\ImportStatus;
use App\Enums\OwnerType;
use App\Enums\PropertyStatus;
use App\Enums\PropertyType;
use App\Enums\RentFrequency;
use App\Enums\Tenure;

/** Select options for the UI, generated from the enums so they always match validation. */
class Options
{
    public static function all(): array
    {
        return [
            'statuses' => PropertyStatus::options(),
            'property_types' => PropertyType::options(),
            'tenures' => Tenure::options(),
            'rent_frequencies' => RentFrequency::options(),
            'providers' => CrmProvider::options(),
            'owner_types' => OwnerType::options(),
            'activity_types' => ActivityType::options(),
            'import_statuses' => ImportStatus::options(),
            'import_source_types' => ImportSourceType::options(),
        ];
    }
}
