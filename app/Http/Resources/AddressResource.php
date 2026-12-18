<?php

namespace App\Http\Resources;

use App\Models\Address;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/** @mixin Address */
class AddressResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->public_id,
            'flat_number' => $this->flat_number,
            'building_name' => $this->building_name,
            'building_number' => $this->building_number,
            'street' => $this->street,
            'address_line_1' => $this->address_line_1,
            'address_line_2' => $this->address_line_2,
            'address_line_3' => $this->address_line_3,
            'locality' => $this->locality,
            'town' => $this->town,
            'county' => $this->county,
            'postcode' => $this->postcode,
            'uprn' => $this->uprn,
            'country' => $this->country,
            'single_line' => $this->single_line,
            'lines' => $this->lines(),
            'properties_count' => $this->whenCounted('properties'),
            'properties' => PropertyResource::collection($this->whenLoaded('properties')),
            'created_at' => $this->created_at?->toIso8601String(),
            'updated_at' => $this->updated_at?->toIso8601String(),
        ];
    }
}
