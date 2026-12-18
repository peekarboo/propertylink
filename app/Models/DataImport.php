<?php

namespace App\Models;

use App\Enums\CrmProvider;
use App\Enums\ImportSourceType;
use App\Enums\ImportStatus;
use App\Models\Concerns\BelongsToCompany;
use App\Models\Concerns\HasPublicId;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class DataImport extends Model
{
    use BelongsToCompany, HasFactory, HasPublicId;

    protected $fillable = [
        'company_id', 'crm_connection_id', 'user_id', 'provider', 'source_type',
        'original_filename', 'stored_path', 'status', 'total_records', 'created_count',
        'updated_count', 'unchanged_count', 'rejected_count', 'summary', 'error_message', 'started_at', 'finished_at',
    ];

    protected $hidden = ['stored_path'];

    protected function casts(): array
    {
        return [
            'provider' => CrmProvider::class,
            'source_type' => ImportSourceType::class,
            'status' => ImportStatus::class,
            'summary' => 'array',
            'started_at' => 'datetime',
            'finished_at' => 'datetime',
        ];
    }

    public function rows(): HasMany
    {
        return $this->hasMany(DataImportRow::class);
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public function crmConnection(): BelongsTo
    {
        return $this->belongsTo(CrmConnection::class);
    }
}
