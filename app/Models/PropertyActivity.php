<?php

namespace App\Models;

use App\Enums\ActivityType;
use App\Models\Concerns\BelongsToCompany;
use App\Models\Concerns\HasPublicId;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class PropertyActivity extends Model
{
    use BelongsToCompany, HasFactory, HasPublicId;

    protected $fillable = [
        'company_id', 'property_id', 'crm_connection_id', 'data_import_id', 'user_id',
        'event_type', 'event_date', 'source', 'description', 'metadata',
    ];

    protected function casts(): array
    {
        return [
            'event_type' => ActivityType::class,
            'event_date' => 'datetime',
            'metadata' => 'array',
        ];
    }

    public function property(): BelongsTo
    {
        return $this->belongsTo(Property::class);
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public function crmConnection(): BelongsTo
    {
        return $this->belongsTo(CrmConnection::class);
    }

    public function dataImport(): BelongsTo
    {
        return $this->belongsTo(DataImport::class);
    }
}
