<?php

namespace App\Models;

use App\Models\Concerns\BelongsToCompany;
use App\Models\Concerns\HasPublicId;
use App\Support\Postcode;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasOne;

/**
 * A physical address. One address can have many property listings over time.
 */
class Address extends Model
{
    use BelongsToCompany, HasFactory, HasPublicId;

    protected $fillable = [
        'company_id', 'flat_number', 'building_name', 'building_number', 'street',
        'address_line_1', 'address_line_2', 'address_line_3', 'locality',
        'town', 'county', 'postcode', 'uprn', 'country',
    ];

    protected $appends = ['single_line'];

    protected static function booted(): void
    {
        static::saving(function (Address $address) {
            $address->postcode = Postcode::format($address->postcode);
            $address->postcode_normalised = Postcode::normalise($address->postcode);
            $address->match_key = static::matchKeyFor($address->getAttributes());
        });
    }

    /**
     * An exact (non-fuzzy) key used to recognise the same address when a CRM
     * does not supply a UPRN: normalised postcode plus the unit and building identifiers.
     */
    public static function matchKeyFor(array $attributes): ?string
    {
        $postcode = Postcode::normalise($attributes['postcode'] ?? null);

        if (! $postcode) {
            return null;
        }

        $parts = [
            $postcode,
            $attributes['flat_number'] ?? null,
            $attributes['building_number'] ?? null,
            $attributes['building_name'] ?? null,
            ($attributes['building_number'] ?? null) || ($attributes['building_name'] ?? null) ? null : ($attributes['street'] ?? $attributes['address_line_1'] ?? null),
        ];

        $normalised = array_map(
            fn ($part) => preg_replace('/[^a-z0-9]/', '', strtolower((string) preg_replace('/^(flat|apartment|apt|unit)\s*/i', '', (string) $part))),
            $parts,
        );

        return implode('|', $normalised);
    }

    /**
     * The company's existing record for the same physical address: by UPRN, or
     * failing that by exact match key (only against addresses without a conflicting UPRN).
     */
    public static function findMatching(array $attributes): ?self
    {
        $uprn = $attributes['uprn'] ?? null;

        if ($uprn && $address = static::query()->where('uprn', $uprn)->first()) {
            return $address;
        }

        if (! $key = static::matchKeyFor($attributes)) {
            return null;
        }

        return static::query()
            ->where('match_key', $key)
            ->where(fn ($q) => $uprn ? $q->whereNull('uprn')->orWhere('uprn', $uprn) : $q)
            ->first();
    }

    public function properties(): HasMany
    {
        return $this->hasMany(Property::class);
    }

    public function latestProperty(): HasOne
    {
        return $this->hasOne(Property::class)->latestOfMany();
    }

    /** @return list<string> */
    public function lines(): array
    {
        $premise = trim(implode(' ', array_filter([$this->building_number, $this->street])));

        $lines = [
            $this->flat_number ? (preg_match('/^\d/', $this->flat_number) ? 'Flat '.$this->flat_number : $this->flat_number) : null,
            $this->building_name,
            $premise ?: null,
            $this->address_line_1,
            $this->address_line_2,
            $this->address_line_3,
            $this->locality,
            $this->town,
            $this->county,
            $this->postcode,
        ];

        return array_values(array_unique(array_filter($lines)));
    }

    public function getSingleLineAttribute(): string
    {
        return implode(', ', $this->lines());
    }

    public function scopeSearch(Builder $query, ?string $term): Builder
    {
        if (! $term = trim((string) $term)) {
            return $query;
        }

        $postcode = Postcode::normalise($term);

        return $query->where(function (Builder $q) use ($term, $postcode) {
            $like = '%'.$term.'%';
            $q->where('street', 'like', $like)
                ->orWhere('building_name', 'like', $like)
                ->orWhere('building_number', $term)
                ->orWhere('flat_number', 'like', $like)
                ->orWhere('address_line_1', 'like', $like)
                ->orWhere('town', 'like', $like)
                ->orWhere('uprn', $term);

            if ($postcode) {
                $q->orWhere('postcode_normalised', 'like', $postcode.'%');
            }
        });
    }
}
