<?php

namespace App\Http\Requests;

use App\Enums\CrmProvider;
use App\Enums\OwnerType;
use App\Http\Requests\Concerns\ScopesToCompany;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class OwnerRequest extends FormRequest
{
    use ScopesToCompany;

    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        $owner = $this->route('owner');
        $sometimes = $owner ? ['sometimes'] : [];
        $type = $this->input('owner_type', $owner?->owner_type?->value);

        return [
            'owner_type' => [...$sometimes, 'required', Rule::enum(OwnerType::class)],
            'title' => ['nullable', 'string', 'max:20'],
            'first_name' => ['nullable', 'string', 'max:191'],
            'last_name' => [Rule::requiredIf($type === OwnerType::Individual->value && (! $owner || $this->has('last_name'))), 'nullable', 'string', 'max:191'],
            'organisation_name' => [Rule::requiredIf($type === OwnerType::Organisation->value && (! $owner || $this->has('organisation_name'))), 'nullable', 'string', 'max:191'],
            'email' => ['nullable', 'email:rfc', 'max:191'],
            'phone' => ['nullable', 'string', 'max:40'],
            'mobile' => ['nullable', 'string', 'max:40'],
            'correspondence_address' => ['nullable', 'string', 'max:191'],
            'correspondence_postcode' => ['nullable', 'string', 'max:12'],
            'notes' => ['nullable', 'string', 'max:5000'],
            'source_provider' => ['nullable', Rule::enum(CrmProvider::class), 'required_with:external_reference'],
            'external_reference' => [
                'nullable', 'string', 'max:191',
                $this->uniqueInCompany('owners', 'external_reference')
                    ->where('source_provider', $this->input('source_provider', $owner?->source_provider?->value))
                    ->ignore($owner?->id),
            ],
        ];
    }

    public function messages(): array
    {
        return [
            'last_name.required' => 'Enter the owner\'s last name.',
            'organisation_name.required' => 'Enter the organisation name.',
            'external_reference.unique' => 'Another owner already uses this external reference for the selected CRM.',
        ];
    }
}
