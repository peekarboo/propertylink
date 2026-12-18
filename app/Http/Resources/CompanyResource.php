<?php

namespace App\Http\Resources;

use App\Models\Company;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/** @mixin Company */
class CompanyResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->public_id,
            'name' => $this->name,
            'slug' => $this->slug,
            'contact_name' => $this->contact_name,
            'email' => $this->email,
            'phone' => $this->phone,
            'website' => $this->website,
            'address_line_1' => $this->address_line_1,
            'address_line_2' => $this->address_line_2,
            'town' => $this->town,
            'postcode' => $this->postcode,
            'is_active' => $this->is_active,
            'users_count' => $this->whenCounted('users'),
            'properties_count' => $this->whenCounted('properties'),
            'owners_count' => $this->whenCounted('owners'),
            'active_connection' => $this->whenLoaded('activeCrmConnection', fn () => $this->activeCrmConnection
                ? CrmConnectionResource::make($this->activeCrmConnection)->resolve($request)
                : null),
            'created_at' => $this->created_at?->toIso8601String(),
            'updated_at' => $this->updated_at?->toIso8601String(),
        ];
    }
}
