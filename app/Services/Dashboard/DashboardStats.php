<?php

namespace App\Services\Dashboard;

use App\Enums\PropertyStatus;
use App\Enums\PropertyType;
use App\Enums\RentFrequency;
use App\Http\Resources\DataImportResource;
use App\Http\Resources\PropertyActivityResource;
use App\Models\Address;
use App\Models\DataImport;
use App\Models\Owner;
use App\Models\Ownership;
use App\Models\Property;
use App\Models\PropertyActivity;
use Illuminate\Support\Facades\DB;

/**
 * Live statistics for the current company's dashboard. All figures come from the database.
 */
class DashboardStats
{
    public function summary(): array
    {
        $vendorOwnerIds = Ownership::query()->where('is_vendor', true)->select('owner_id');
        $landlordOwnerIds = Ownership::query()->where('is_landlord', true)->select('owner_id');

        $statusCounts = Property::query()
            ->select('status', DB::raw('count(*) as aggregate'))
            ->groupBy('status')
            ->pluck('aggregate', 'status');

        $typeCounts = Property::query()
            ->select('property_type', DB::raw('count(*) as aggregate'))
            ->groupBy('property_type')
            ->pluck('aggregate', 'property_type');

        $flatTypes = array_map(fn (PropertyType $t) => $t->value, array_filter(PropertyType::cases(), fn ($t) => $t->isFlat()));

        return [
            'totals' => [
                'properties' => Property::query()->count(),
                'addresses' => Address::query()->count(),
                'owners' => Owner::query()->count(),
                'vendors' => Owner::query()->whereIn('id', $vendorOwnerIds)->count(),
                'landlords' => Owner::query()->whereIn('id', $landlordOwnerIds)->count(),
                'vendor_and_landlord' => Owner::query()->whereIn('id', $vendorOwnerIds)->whereIn('id', $landlordOwnerIds)->count(),
                'multi_property_owners' => Owner::query()->has('ownerships', '>', 1)->count(),
                'activities_30_days' => PropertyActivity::query()->where('event_date', '>=', now()->subDays(30))->count(),
                'imports' => DataImport::query()->count(),
            ],
            'statuses' => array_map(fn (PropertyStatus $s) => [
                'value' => $s->value,
                'label' => $s->label(),
                'count' => (int) ($statusCounts[$s->value] ?? 0),
            ], PropertyStatus::cases()),
            'types' => array_values(array_filter(array_map(fn (PropertyType $t) => [
                'value' => $t->value,
                'label' => $t->label(),
                'count' => (int) ($typeCounts[$t->value] ?? 0),
            ], PropertyType::cases()), fn ($row) => $row['count'] > 0)),
            'houses_vs_flats' => [
                'flats' => (int) collect($typeCounts)->only($flatTypes)->sum(),
                'houses' => (int) collect($typeCounts)->except([...$flatTypes, PropertyType::Other->value, ''])->sum(),
            ],
            'averages' => [
                'asking_price' => (int) Property::query()->whereIn('status', [PropertyStatus::ForSale->value, PropertyStatus::UnderOffer->value])->avg('asking_price'),
                'monthly_rent' => (int) Property::query()->where('status', PropertyStatus::ToLet->value)->where('rent_frequency', RentFrequency::Monthly->value)->avg('rental_price'),
            ],
            'listings_by_month' => $this->listingsByMonth(),
        ];
    }

    public function recentActivity(int $limit = 8): array
    {
        return PropertyActivity::query()
            ->with('property.address')
            ->orderByDesc('event_date')
            ->orderByDesc('id')
            ->limit($limit)
            ->get()
            ->map(fn ($activity) => PropertyActivityResource::make($activity)->resolve())
            ->all();
    }

    public function recentImports(int $limit = 5): array
    {
        return DataImport::query()
            ->latest()
            ->limit($limit)
            ->get()
            ->map(fn ($import) => DataImportResource::make($import)->resolve())
            ->all();
    }

    /** New listings per month for the last 12 months (by listing creation date). */
    private function listingsByMonth(): array
    {
        $start = now()->startOfMonth()->subMonths(11);
        $expression = match (DB::connection()->getDriverName()) {
            'sqlite' => "strftime('%Y-%m', created_at)",
            'pgsql' => "to_char(created_at, 'YYYY-MM')",
            default => "DATE_FORMAT(created_at, '%Y-%m')",
        };

        $counts = Property::query()
            ->where('created_at', '>=', $start)
            ->selectRaw("{$expression} as month, count(*) as aggregate")
            ->groupBy('month')
            ->pluck('aggregate', 'month');

        return collect(range(0, 11))->map(function ($offset) use ($start, $counts) {
            $month = $start->copy()->addMonths($offset);

            return ['month' => $month->format('Y-m'), 'label' => $month->format('M y'), 'count' => (int) ($counts[$month->format('Y-m')] ?? 0)];
        })->all();
    }
}
