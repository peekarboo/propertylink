<?php

namespace App\Models;

use App\Enums\CrmProvider;
use App\Models\Concerns\BelongsToCompany;
use App\Models\Concerns\HasPublicId;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\Pivot;

/**
 * Links an owner to a property and records their role(s) for that property.
 */
class Ownership extends Pivot
{
    use BelongsToCompany, HasFactory, HasPublicId;

    protected $table = 'ownerships';

    public $incrementing = true;

    protected $fillable = [
        'company_id', 'property_id', 'owner_id', 'is_vendor', 'is_landlord',
        'is_primary_contact', 'ownership_share', 'started_at', 'ended_at', 'source_provider',
    ];

    protected function casts(): array
    {
        return [
            'is_vendor' => 'boolean',
            'is_landlord' => 'boolean',
            'is_primary_contact' => 'boolean',
            'ownership_share' => 'decimal:2',
            'started_at' => 'date',
            'ended_at' => 'date',
            'source_provider' => CrmProvider::class,
        ];
    }

    public function property(): BelongsTo
    {
        return $this->belongsTo(Property::class);
    }

    public function owner(): BelongsTo
    {
        return $this->belongsTo(Owner::class);
    }

    /** @return list<string> */
    public function roles(): array
    {
        return array_values(array_filter([
            $this->is_vendor ? 'vendor' : null,
            $this->is_landlord ? 'landlord' : null,
        ]));
    }
}
