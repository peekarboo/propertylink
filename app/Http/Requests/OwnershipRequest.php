<?php

namespace App\Http\Requests;

use App\Http\Requests\Concerns\ScopesToCompany;
use App\Models\Owner;
use App\Models\Ownership;
use App\Models\Property;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Validator;

class OwnershipRequest extends FormRequest
{
    use ScopesToCompany;

    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        $isUpdate = $this->route('ownership') !== null;

        return [
            'property_id' => [$isUpdate ? 'prohibited' : 'required', 'string', $this->existsInCompany('properties')],
            'owner_id' => [$isUpdate ? 'prohibited' : 'required', 'string', $this->existsInCompany('owners')],
            'is_vendor' => ['sometimes', 'boolean'],
            'is_landlord' => ['sometimes', 'boolean'],
            'is_primary_contact' => ['sometimes', 'boolean'],
            'ownership_share' => ['nullable', 'numeric', 'between:0,100'],
            'started_at' => ['nullable', 'date'],
            'ended_at' => ['nullable', 'date', 'after_or_equal:started_at'],
        ];
    }

    public function after(): array
    {
        return [
            function (Validator $validator) {
                $ownership = $this->route('ownership');
                $vendor = $this->boolean('is_vendor', (bool) $ownership?->is_vendor);
                $landlord = $this->boolean('is_landlord', (bool) $ownership?->is_landlord);

                if (! $vendor && ! $landlord) {
                    $validator->errors()->add('roles', 'Choose at least one role: vendor, landlord or both.');
                }

                if (! $ownership && $this->filled(['property_id', 'owner_id'])) {
                    $propertyId = Property::query()->where('public_id', $this->input('property_id'))->value('id');
                    $ownerId = Owner::query()->where('public_id', $this->input('owner_id'))->value('id');

                    if ($propertyId && $ownerId && Ownership::query()->where('property_id', $propertyId)->where('owner_id', $ownerId)->exists()) {
                        $validator->errors()->add('owner_id', 'This owner is already associated with the property.');
                    }
                }
            },
        ];
    }

    public function messages(): array
    {
        return [
            'property_id.exists' => 'The selected property was not found.',
            'owner_id.exists' => 'The selected owner was not found.',
        ];
    }
}
