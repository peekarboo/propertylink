<?php

namespace App\Http\Resources;

use App\Enums\CrmProvider;
use App\Models\PropertyActivity;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/** @mixin PropertyActivity */
class PropertyActivityResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->public_id,
            'event_type' => $this->event_type->value,
            'event_label' => $this->event_type->label(),
            'event_date' => $this->event_date?->toIso8601String(),
            'source' => $this->source,
            'source_label' => CrmProvider::tryFrom((string) $this->source)?->label() ?? ucfirst((string) $this->source),
            'description' => $this->description,
            'metadata' => $this->metadata ?? (object) [],
            'property' => $this->whenLoaded('property', fn () => [
                'id' => $this->property->public_id,
                'external_reference' => $this->property->external_reference,
                'address' => $this->property->relationLoaded('address') ? $this->property->address?->single_line : null,
            ]),
            'user' => $this->whenLoaded('user', fn () => $this->user ? ['name' => $this->user->name] : null),
            'import_id' => $this->whenLoaded('dataImport', fn () => $this->dataImport?->public_id),
            'created_at' => $this->created_at?->toIso8601String(),
        ];
    }
}
