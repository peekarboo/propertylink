<?php

namespace App\Http\Resources;

use App\Models\Owner;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/** @mixin Owner */
class OwnerResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->public_id,
            'external_reference' => $this->external_reference,
            'source_provider' => $this->source_provider?->value,
            'source_provider_label' => $this->source_provider?->label() ?? 'Manual',
            'owner_type' => $this->owner_type?->value,
            'title' => $this->title,
            'first_name' => $this->first_name,
            'last_name' => $this->last_name,
            'organisation_name' => $this->organisation_name,
            'display_name' => $this->display_name,
            'email' => $this->email,
            'phone' => $this->phone,
            'mobile' => $this->mobile,
            'correspondence_address' => $this->correspondence_address,
            'correspondence_postcode' => $this->correspondence_postcode,
            'notes' => $this->notes,
            'properties_count' => $this->whenCounted('ownerships'),
            'vendor_count' => $this->whenHas('vendor_count', fn () => (int) $this->vendor_count),
            'landlord_count' => $this->whenHas('landlord_count', fn () => (int) $this->landlord_count),
            'properties' => $this->whenLoaded('ownerships', fn () => $this->ownerships->map(fn ($ownership) => OwnershipResource::make($ownership)->resolve($request))->all()),
            'created_at' => $this->created_at?->toIso8601String(),
            'updated_at' => $this->updated_at?->toIso8601String(),
        ];
    }
}
