<?php

namespace App\Models\Concerns;

use Illuminate\Support\Str;

/**
 * Gives a model a stable, opaque public identifier (a ULID) used in URLs and the API.
 * It is internal to the platform and independent of any CRM identifier.
 */
trait HasPublicId
{
    public static function bootHasPublicId(): void
    {
        static::creating(function ($model) {
            if (empty($model->public_id)) {
                $model->public_id = (string) Str::ulid();
            }
        });
    }

    public function getRouteKeyName(): string
    {
        return 'public_id';
    }
}
