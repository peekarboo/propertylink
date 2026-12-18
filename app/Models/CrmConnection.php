<?php

namespace App\Models;

use App\Enums\CrmProvider;
use App\Models\Concerns\BelongsToCompany;
use App\Models\Concerns\HasPublicId;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Facades\DB;

class CrmConnection extends Model
{
    use BelongsToCompany, HasFactory, HasPublicId;

    protected $fillable = [
        'company_id', 'provider', 'name', 'base_url', 'account_reference',
        'credentials', 'settings', 'is_active',
    ];

    protected $hidden = ['credentials'];

    protected function casts(): array
    {
        return [
            'provider' => CrmProvider::class,
            'credentials' => 'encrypted:array',
            'settings' => 'array',
            'is_active' => 'boolean',
            'last_tested_at' => 'datetime',
            'last_synced_at' => 'datetime',
        ];
    }

    protected static function booted(): void
    {
        static::saving(function (CrmConnection $connection) {
            $connection->active_slot = $connection->is_active ? 1 : null;
        });
    }

    /**
     * Make this the company's only active connection. Any other active
     * connection for the same company is deactivated in the same transaction.
     */
    public function activate(): void
    {
        DB::transaction(function () {
            static::withoutGlobalScopes()
                ->where('company_id', $this->company_id)
                ->whereKeyNot($this->getKey())
                ->where('is_active', true)
                ->update(['is_active' => false, 'active_slot' => null]);

            $this->is_active = true;
            $this->save();
        });
    }

    public function deactivate(): void
    {
        $this->is_active = false;
        $this->save();
    }

    /** Credential values with secrets masked, safe to send to the browser. */
    public function maskedCredentials(): array
    {
        return collect($this->credentials ?? [])
            ->map(fn ($value) => is_string($value) && strlen($value) > 4
                ? str_repeat('•', 8).substr($value, -4)
                : '••••')
            ->all();
    }

    public function imports(): HasMany
    {
        return $this->hasMany(DataImport::class);
    }
}
