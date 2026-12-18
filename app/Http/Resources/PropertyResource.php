<?php

namespace App\Http\Resources;

use App\Models\Property;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/** @mixin Property */
class PropertyResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->public_id,
            'external_reference' => $this->external_reference,
            'source_provider' => $this->source_provider?->value,
            'source_provider_label' => $this->source_provider?->label() ?? 'Manual',
            'property_type' => $this->property_type?->value,
            'property_type_label' => $this->property_type?->label(),
            'bedrooms' => $this->bedrooms,
            'bathrooms' => $this->bathrooms,
            'tenure' => $this->tenure?->value,
            'tenure_label' => $this->tenure?->label(),
            'asking_price' => $this->asking_price,
            'rental_price' => $this->rental_price,
            'rent_frequency' => $this->rent_frequency?->value,
            'status' => $this->status?->value,
            'status_label' => $this->status?->label(),
            'external_status' => $this->external_status,
            'summary' => $this->summary,
            'listed_at' => $this->listed_at?->toIso8601String(),
            'external_created_at' => $this->external_created_at?->toIso8601String(),
            'external_updated_at' => $this->external_updated_at?->toIso8601String(),
            'address' => $this->whenLoaded('address', fn () => AddressResource::make($this->address)->resolve($request)),
            'owners' => $this->whenLoaded('ownerships', fn () => $this->ownerships->map(fn ($ownership) => OwnershipResource::make($ownership)->resolve($request))->all()),
            'owners_count' => $this->whenCounted('ownerships'),
            'crm_connection' => $this->whenLoaded('crmConnection', fn () => $this->crmConnection ? [
                'id' => $this->crmConnection->public_id,
                'name' => $this->crmConnection->name,
            ] : null),
            'source_import' => $this->whenLoaded('sourceImport', fn () => $this->sourceImport ? [
                'id' => $this->sourceImport->public_id,
                'source_type' => $this->sourceImport->source_type->value,
                'original_filename' => $this->sourceImport->original_filename,
                'created_at' => $this->sourceImport->created_at?->toIso8601String(),
            ] : null),
            'created_at' => $this->created_at?->toIso8601String(),
            'updated_at' => $this->updated_at?->toIso8601String(),
        ];
    }
}
