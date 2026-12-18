<?php

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\Rule;

class CompanyRequest extends FormRequest
{
    public function authorize(): bool
    {
        $company = $this->route('company');

        return $company ? Gate::allows('update-company', $company) : Gate::allows('manage-companies');
    }

    public function rules(): array
    {
        $company = $this->route('company');
        $sometimes = $company ? ['sometimes'] : [];

        return [
            'name' => [...$sometimes, 'required', 'string', 'max:191', Rule::unique('companies', 'name')->ignore($company?->id)],
            'contact_name' => ['nullable', 'string', 'max:191'],
            'email' => ['nullable', 'email:rfc', 'max:191'],
            'phone' => ['nullable', 'string', 'max:40'],
            'website' => ['nullable', 'url:http,https', 'max:191'],
            'address_line_1' => ['nullable', 'string', 'max:191'],
            'address_line_2' => ['nullable', 'string', 'max:191'],
            'town' => ['nullable', 'string', 'max:191'],
            'postcode' => ['nullable', 'string', 'max:12'],
            // Only platform administrators can deactivate a company.
            'is_active' => [Gate::allows('manage-companies') ? 'sometimes' : 'prohibited', 'boolean'],
        ];
    }
}
