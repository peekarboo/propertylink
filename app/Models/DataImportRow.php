<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * The outcome of a single source record within an import. Tenant isolation is
 * inherited from the parent import, which is always loaded through its scope.
 */
class DataImportRow extends Model
{
    public const OUTCOME_CREATED = 'created';

    public const OUTCOME_UPDATED = 'updated';

    public const OUTCOME_REJECTED = 'rejected';

    protected $fillable = [
        'data_import_id', 'row_number', 'external_reference', 'outcome', 'property_id', 'errors', 'payload',
    ];

    protected function casts(): array
    {
        return [
            'errors' => 'array',
            'payload' => 'array',
        ];
    }

    public function dataImport(): BelongsTo
    {
        return $this->belongsTo(DataImport::class);
    }

    public function property(): BelongsTo
    {
        return $this->belongsTo(Property::class);
    }
}
