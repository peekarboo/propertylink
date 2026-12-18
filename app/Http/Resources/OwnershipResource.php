<?php

namespace App\Http\Resources;

use App\Models\Ownership;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/** @mixin Ownership */
class OwnershipResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->public_id,
            'roles' => $this->roles(),
            'is_vendor' => $this->is_vendor,
            'is_landlord' => $this->is_landlord,
            'is_primary_contact' => $this->is_primary_contact,
            'ownership_share' => $this->ownership_share !== null ? (float) $this->ownership_share : null,
            'started_at' => $this->started_at?->toDateString(),
            'ended_at' => $this->ended_at?->toDateString(),
            'source_provider' => $this->source_provider?->value,
            'owner' => $this->whenLoaded('owner', fn () => [
                'id' => $this->owner->public_id,
                'display_name' => $this->owner->display_name,
                'owner_type' => $this->owner->owner_type?->value,
                'email' => $this->owner->email,
                'phone' => $this->owner->phone ?? $this->owner->mobile,
                'external_reference' => $this->owner->external_reference,
            ]),
            'property' => $this->whenLoaded('property', fn () => [
                'id' => $this->property->public_id,
                'external_reference' => $this->property->external_reference,
                'status' => $this->property->status?->value,
                'status_label' => $this->property->status?->label(),
                'property_type_label' => $this->property->property_type?->label(),
                'asking_price' => $this->property->asking_price,
                'rental_price' => $this->property->rental_price,
                'rent_frequency' => $this->property->rent_frequency?->value,
                'address' => $this->property->relationLoaded('address') ? $this->property->address?->single_line : null,
            ]),
            'created_at' => $this->created_at?->toIso8601String(),
        ];
    }
}
