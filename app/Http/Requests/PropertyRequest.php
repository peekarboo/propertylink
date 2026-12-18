<?php

namespace App\Http\Requests;

use App\Enums\CrmProvider;
use App\Enums\PropertyStatus;
use App\Enums\PropertyType;
use App\Enums\RentFrequency;
use App\Enums\Tenure;
use App\Http\Requests\Concerns\ScopesToCompany;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class PropertyRequest extends FormRequest
{
    use ScopesToCompany;

    public function authorize(): bool
    {
        return true;
    }

    protected function prepareForValidation(): void
    {
        foreach (['asking_price', 'rental_price', 'bedrooms', 'bathrooms', 'external_reference', 'source_provider', 'address_id', 'rent_frequency', 'tenure', 'property_type'] as $field) {
            if ($this->has($field) && $this->input($field) === '') {
                $this->merge([$field => null]);
            }
        }
    }

    public function rules(): array
    {
        $property = $this->route('property');
        $isUpdate = $property !== null;
        $sometimes = $isUpdate ? ['sometimes'] : [];

        $rules = [
            'address_id' => ['nullable', 'string', $this->existsInCompany('addresses')],
            'address' => [$isUpdate ? 'sometimes' : 'required_without:address_id', 'array'],
            'source_provider' => ['nullable', Rule::enum(CrmProvider::class), 'required_with:external_reference'],
            'external_reference' => [
                'nullable', 'string', 'max:191',
                $this->uniqueInCompany('properties', 'external_reference')
                    ->where('source_provider', $this->input('source_provider', $property?->source_provider?->value))
                    ->ignore($property?->id),
            ],
            'property_type' => ['nullable', Rule::enum(PropertyType::class)],
            'bedrooms' => ['nullable', 'integer', 'between:0,30'],
            'bathrooms' => ['nullable', 'integer', 'between:0,20'],
            'tenure' => ['nullable', Rule::enum(Tenure::class)],
            'asking_price' => ['nullable', 'integer', 'between:1,100000000'],
            'rental_price' => ['nullable', 'integer', 'between:1,1000000'],
            'rent_frequency' => ['nullable', 'required_with:rental_price', Rule::enum(RentFrequency::class)],
            'status' => [...$sometimes, 'required', Rule::enum(PropertyStatus::class)],
            'summary' => ['nullable', 'string', 'max:2000'],
            'listed_at' => ['nullable', 'date'],
        ];

        if ($this->has('address') && ! $this->filled('address_id')) {
            $rules += AddressRequest::fieldRules('address.');
        }

        return $rules;
    }

    public function messages(): array
    {
        return [
            'external_reference.unique' => 'Another property already uses this external reference for the selected CRM.',
            'source_provider.required_with' => 'Choose the CRM that the external reference belongs to.',
            'address.required_without' => 'Choose an existing address or enter a new one.',
            'address.postcode.regex' => 'Enter a valid UK postcode.',
            'address.postcode.required' => 'Enter the postcode.',
            'address.town.required' => 'Enter the town or city.',
            'address.street.required_without_all' => 'Enter a street, building number or building name.',
        ];
    }

    public function attributes(): array
    {
        return collect(AddressRequest::fieldRules('address.'))
            ->keys()
            ->mapWithKeys(fn ($key) => [$key => str_replace('_', ' ', substr($key, 8))])
            ->all();
    }
}
