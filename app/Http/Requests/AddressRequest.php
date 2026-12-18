<?php

namespace App\Http\Requests;

use App\Http\Requests\Concerns\ScopesToCompany;
use App\Support\Postcode;
use Illuminate\Foundation\Http\FormRequest;

class AddressRequest extends FormRequest
{
    use ScopesToCompany;

    public function authorize(): bool
    {
        return true;
    }

    /** Address rules, optionally nested under a prefix such as "address.". */
    public static function fieldRules(string $prefix = '', bool $required = true): array
    {
        $req = $required ? 'required' : 'sometimes';
        $premise = [$prefix.'building_number', $prefix.'building_name', $prefix.'street', $prefix.'address_line_1'];

        return [
            $prefix.'flat_number' => ['nullable', 'string', 'max:50'],
            $prefix.'building_name' => ['nullable', 'string', 'max:191'],
            $prefix.'building_number' => ['nullable', 'string', 'max:20'],
            $prefix.'street' => ['nullable', 'string', 'max:191', ...($required ? ['required_without_all:'.implode(',', array_diff($premise, [$prefix.'street']))] : [])],
            $prefix.'address_line_1' => ['nullable', 'string', 'max:191'],
            $prefix.'address_line_2' => ['nullable', 'string', 'max:191'],
            $prefix.'address_line_3' => ['nullable', 'string', 'max:191'],
            $prefix.'locality' => ['nullable', 'string', 'max:191'],
            $prefix.'town' => [$req, 'string', 'max:191'],
            $prefix.'county' => ['nullable', 'string', 'max:191'],
            $prefix.'postcode' => [$req, 'string', 'max:12', 'regex:'.Postcode::PATTERN],
            $prefix.'uprn' => ['nullable', 'regex:/^\d{1,12}$/'],
        ];
    }

    public function rules(): array
    {
        $address = $this->route('address');
        $rules = static::fieldRules('', required: ! $this->isMethod('PATCH'));
        $rules['uprn'][] = $this->uniqueInCompany('addresses', 'uprn')->ignore($address?->id);

        return $rules;
    }

    public function messages(): array
    {
        return [
            'postcode.regex' => 'Enter a valid UK postcode.',
            'uprn.regex' => 'The UPRN must be up to 12 digits.',
            'uprn.unique' => 'Another address already has this UPRN.',
            'street.required_without_all' => 'Enter a street, building number or building name.',
        ];
    }
}
