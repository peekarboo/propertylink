<?php

namespace App\Models;

use App\Enums\CrmProvider;
use App\Enums\OwnerType;
use App\Models\Concerns\BelongsToCompany;
use App\Models\Concerns\HasPublicId;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\Relations\HasMany;

/**
 * An individual or organisation that owns one or more properties.
 * Whether they are a vendor or landlord is recorded per property on the ownership.
 */
class Owner extends Model
{
    use BelongsToCompany, HasFactory, HasPublicId;

    protected $fillable = [
        'company_id', 'crm_connection_id', 'source_import_id', 'source_provider', 'external_reference',
        'owner_type', 'title', 'first_name', 'last_name', 'organisation_name', 'display_name',
        'email', 'phone', 'mobile', 'correspondence_address', 'correspondence_postcode', 'notes',
    ];

    protected function casts(): array
    {
        return [
            'owner_type' => OwnerType::class,
            'source_provider' => CrmProvider::class,
        ];
    }

    protected static function booted(): void
    {
        static::saving(function (Owner $owner) {
            $owner->display_name = $owner->owner_type === OwnerType::Organisation
                ? ($owner->organisation_name ?: 'Unnamed organisation')
                : (trim(implode(' ', array_filter([$owner->title, $owner->first_name, $owner->last_name]))) ?: ($owner->organisation_name ?: 'Unnamed owner'));
        });
    }

    public function ownerships(): HasMany
    {
        return $this->hasMany(Ownership::class);
    }

    public function properties(): BelongsToMany
    {
        return $this->belongsToMany(Property::class, 'ownerships')
            ->using(Ownership::class)
            ->withPivot(['public_id', 'is_vendor', 'is_landlord', 'is_primary_contact', 'ownership_share', 'started_at', 'ended_at'])
            ->withTimestamps();
    }

    public function scopeVendors(Builder $query): Builder
    {
        return $query->whereHas('ownerships', fn (Builder $q) => $q->where('is_vendor', true));
    }

    public function scopeLandlords(Builder $query): Builder
    {
        return $query->whereHas('ownerships', fn (Builder $q) => $q->where('is_landlord', true));
    }

    public function scopeSearch(Builder $query, ?string $term): Builder
    {
        if (! $term = trim((string) $term)) {
            return $query;
        }

        return $query->where(function (Builder $q) use ($term) {
            $like = '%'.$term.'%';
            $q->where('display_name', 'like', $like)
                ->orWhere('email', 'like', $like)
                ->orWhere('phone', 'like', $like)
                ->orWhere('mobile', 'like', $like)
                ->orWhere('external_reference', 'like', $like);
        });
    }

    /**
     * @param  array<string, mixed>  $filters
     */
    public function scopeFilter(Builder $query, array $filters): Builder
    {
        return $query
            ->search($filters['search'] ?? null)
            ->when($filters['owner_type'] ?? null, fn (Builder $q, $type) => $q->where('owner_type', $type))
            ->when($filters['source_provider'] ?? null, function (Builder $q, $provider) {
                $provider === 'manual' ? $q->whereNull('source_provider') : $q->where('source_provider', $provider);
            })
            ->when($filters['role'] ?? null, function (Builder $q, $role) {
                match ($role) {
                    'vendor' => $q->vendors(),
                    'landlord' => $q->landlords(),
                    'both' => $q->vendors()->landlords(),
                    default => null,
                };
            });
    }
}
