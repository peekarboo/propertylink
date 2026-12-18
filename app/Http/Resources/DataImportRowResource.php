<?php

namespace App\Http\Resources;

use App\Models\DataImportRow;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/** @mixin DataImportRow */
class DataImportRowResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        return [
            'row_number' => $this->row_number,
            'external_reference' => $this->external_reference,
            'outcome' => $this->outcome,
            'errors' => $this->errors ?? [],
            'payload' => $this->payload,
            'property_id' => $this->whenLoaded('property', fn () => $this->property?->public_id),
        ];
    }
}
