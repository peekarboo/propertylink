<?php

namespace App\Models;

use App\Models\Concerns\HasPublicId;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasOne;

class Company extends Model
{
    use HasFactory, HasPublicId;

    protected $fillable = [
        'name', 'slug', 'contact_name', 'email', 'phone', 'website',
        'address_line_1', 'address_line_2', 'town', 'postcode', 'is_active',
    ];

    protected function casts(): array
    {
        return ['is_active' => 'boolean'];
    }

    public function users(): HasMany
    {
        return $this->hasMany(User::class);
    }

    public function crmConnections(): HasMany
    {
        return $this->hasMany(CrmConnection::class)->withoutGlobalScopes();
    }

    public function activeCrmConnection(): HasOne
    {
        return $this->hasOne(CrmConnection::class)->withoutGlobalScopes()->where('is_active', true);
    }

    public function properties(): HasMany
    {
        return $this->hasMany(Property::class)->withoutGlobalScopes();
    }

    public function owners(): HasMany
    {
        return $this->hasMany(Owner::class)->withoutGlobalScopes();
    }
}
