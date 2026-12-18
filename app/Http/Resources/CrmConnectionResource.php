<?php

namespace App\Http\Resources;

use App\Models\CrmConnection;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/** @mixin CrmConnection */
class CrmConnectionResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->public_id,
            'provider' => $this->provider->value,
            'provider_label' => $this->provider->label(),
            'name' => $this->name,
            'base_url' => $this->base_url,
            'account_reference' => $this->account_reference,
            // Secrets are never returned, only masked values.
            'credentials' => $this->maskedCredentials(),
            'is_active' => $this->is_active,
            'last_test_status' => $this->last_test_status,
            'last_test_message' => $this->last_test_message,
            'last_tested_at' => $this->last_tested_at?->toIso8601String(),
            'last_synced_at' => $this->last_synced_at?->toIso8601String(),
            'imports_count' => $this->whenCounted('imports'),
            'created_at' => $this->created_at?->toIso8601String(),
            'updated_at' => $this->updated_at?->toIso8601String(),
        ];
    }
}
