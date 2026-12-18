<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/** @mixin \App\Models\DataImport */
class DataImportResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->public_id,
            'provider' => $this->provider->value,
            'provider_label' => $this->provider->label(),
            'source_type' => $this->source_type->value,
            'source_type_label' => $this->source_type->label(),
            'original_filename' => $this->original_filename,
            'status' => $this->status->value,
            'status_label' => $this->status->label(),
            'is_finished' => $this->status->isFinished(),
            'total_records' => $this->total_records,
            'created_count' => $this->created_count,
            'updated_count' => $this->updated_count,
            'rejected_count' => $this->rejected_count,
            'unchanged_count' => (int) ($this->summary['unchanged'] ?? 0),
            'summary' => $this->summary ?? (object) [],
            'error_message' => $this->error_message,
            'user' => $this->whenLoaded('user', fn () => $this->user ? ['name' => $this->user->name] : null),
            'crm_connection' => $this->whenLoaded('crmConnection', fn () => $this->crmConnection ? ['id' => $this->crmConnection->public_id, 'name' => $this->crmConnection->name] : null),
            'started_at' => $this->started_at?->toIso8601String(),
            'finished_at' => $this->finished_at?->toIso8601String(),
            'created_at' => $this->created_at?->toIso8601String(),
        ];
    }
}
