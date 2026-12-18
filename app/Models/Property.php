<?php

namespace App\Models;

use App\Enums\CrmProvider;
use App\Enums\PropertyStatus;
use App\Enums\PropertyType;
use App\Enums\RentFrequency;
use App\Enums\Tenure;
use App\Models\Concerns\BelongsToCompany;
use App\Models\Concerns\HasPublicId;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\Relations\HasMany;

/**
 * A property listing: one marketing instance of a physical address.
 */
class Property extends Model
{
    use BelongsToCompany, HasFactory, HasPublicId;

    protected $fillable = [
        'company_id', 'address_id', 'crm_connection_id', 'source_import_id', 'source_provider',
        'external_reference', 'property_type', 'bedrooms', 'bathrooms', 'tenure',
        'asking_price', 'rental_price', 'rent_frequency', 'status', 'external_status',
        'summary', 'listed_at', 'external_created_at', 'external_updated_at', 'source_data',
    ];

    protected $hidden = ['source_data'];

    protected function casts(): array
    {
        return [
            'source_provider' => CrmProvider::class,
            'property_type' => PropertyType::class,
            'tenure' => Tenure::class,
            'status' => PropertyStatus::class,
            'rent_frequency' => RentFrequency::class,
            'bedrooms' => 'integer',
            'bathrooms' => 'integer',
            'asking_price' => 'integer',
            'rental_price' => 'integer',
            'listed_at' => 'datetime',
            'external_created_at' => 'datetime',
            'external_updated_at' => 'datetime',
            'source_data' => 'array',
        ];
    }

    public function address(): BelongsTo
    {
        return $this->belongsTo(Address::class);
    }

    public function crmConnection(): BelongsTo
    {
        return $this->belongsTo(CrmConnection::class);
    }

    public function sourceImport(): BelongsTo
    {
        return $this->belongsTo(DataImport::class, 'source_import_id');
    }

    public function ownerships(): HasMany
    {
        return $this->hasMany(Ownership::class);
    }

    public function owners(): BelongsToMany
    {
        return $this->belongsToMany(Owner::class, 'ownerships')
            ->using(Ownership::class)
            ->withPivot(['public_id', 'is_vendor', 'is_landlord', 'is_primary_contact', 'ownership_share', 'started_at', 'ended_at'])
            ->withTimestamps();
    }

    public function activities(): HasMany
    {
        return $this->hasMany(PropertyActivity::class);
    }

    /**
     * Apply the standard property listing filters (search, status, type, etc.).
     *
     * @param  array<string, mixed>  $filters
     */
    public function scopeFilter(Builder $query, array $filters): Builder
    {
        return $query
            ->when($filters['search'] ?? null, function (Builder $q, string $term) {
                $q->where(function (Builder $q) use ($term) {
                    $q->where('properties.external_reference', 'like', '%'.$term.'%')
                        ->orWhere('properties.public_id', $term)
                        ->orWhereHas('address', fn (Builder $a) => $a->search($term));
                });
            })
            ->when($filters['status'] ?? null, fn (Builder $q, $status) => $q->whereIn('properties.status', (array) $status))
            ->when($filters['property_type'] ?? null, fn (Builder $q, $type) => $q->whereIn('properties.property_type', (array) $type))
            ->when($filters['tenure'] ?? null, fn (Builder $q, $tenure) => $q->where('properties.tenure', $tenure))
            ->when($filters['source_provider'] ?? null, function (Builder $q, $provider) {
                $provider === 'manual'
                    ? $q->whereNull('properties.source_provider')
                    : $q->where('properties.source_provider', $provider);
            })
            ->when($filters['market'] ?? null, function (Builder $q, $market) {
                $statuses = collect(PropertyStatus::cases())
                    ->filter(fn (PropertyStatus $s) => $market === 'sales' ? $s->isSales() : $s->isLettings())
                    ->map->value->all();
                $q->whereIn('properties.status', $statuses);
            })
            ->when(isset($filters['min_bedrooms']) && $filters['min_bedrooms'] !== '', fn (Builder $q) => $q->where('properties.bedrooms', '>=', (int) $filters['min_bedrooms']))
            ->when(isset($filters['max_bedrooms']) && $filters['max_bedrooms'] !== '', fn (Builder $q) => $q->where('properties.bedrooms', '<=', (int) $filters['max_bedrooms']))
            ->when(isset($filters['min_price']) && $filters['min_price'] !== '', fn (Builder $q) => $q->where('properties.asking_price', '>=', (int) $filters['min_price']))
            ->when(isset($filters['max_price']) && $filters['max_price'] !== '', fn (Builder $q) => $q->where('properties.asking_price', '<=', (int) $filters['max_price']))
            ->when($filters['address'] ?? null, fn (Builder $q, $addressId) => $q->whereHas('address', fn (Builder $a) => $a->where('public_id', $addressId)));
    }
}
