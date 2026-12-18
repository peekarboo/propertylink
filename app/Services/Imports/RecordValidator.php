<?php

namespace App\Services\Imports;

use App\Crm\Contracts\CrmAdapter;
use App\Crm\Data\OwnerRecord;
use App\Crm\Data\PropertyRecord;
use App\Support\Postcode;
use Illuminate\Support\Facades\Validator;

/**
 * Validates a mapped record against the platform's rules before anything is written.
 */
class RecordValidator
{
    /** @return list<string> validation messages; empty when the record is valid */
    public function validate(PropertyRecord $record, CrmAdapter $adapter): array
    {
        $a = $record->address;

        $data = [
            'external_reference' => $record->externalReference,
            'status' => $record->status?->value,
            'postcode' => $a->postcode,
            'premise' => $a->buildingNumber ?? $a->buildingName ?? $a->street ?? $a->addressLine1,
            'town' => $a->town,
            'uprn' => $a->uprn,
            'bedrooms' => $record->bedrooms,
            'bathrooms' => $record->bathrooms,
            'asking_price' => $record->askingPrice,
            'rental_price' => $record->rentalPrice,
            'owners' => array_map(fn (OwnerRecord $o) => [
                'external_reference' => $o->externalReference,
                'name' => $o->lastName ?? $o->organisationName ?? $o->firstName,
                'email' => $o->email,
                'role' => $o->isVendor || $o->isLandlord ? 'set' : null,
            ], $record->owners),
        ];

        $validator = Validator::make($data, [
            'external_reference' => ['required', 'string', 'max:191', 'regex:'.$adapter->propertyReferencePattern()],
            'status' => ['required'],
            'postcode' => ['required', 'string', 'regex:'.Postcode::PATTERN],
            'premise' => ['required', 'string', 'max:191'],
            'town' => ['required', 'string', 'max:191'],
            'uprn' => ['nullable', 'regex:/^\d{1,12}$/'],
            'bedrooms' => ['nullable', 'integer', 'between:0,30'],
            'bathrooms' => ['nullable', 'integer', 'between:0,20'],
            'asking_price' => ['nullable', 'integer', 'between:1,100000000'],
            'rental_price' => ['nullable', 'integer', 'between:1,1000000'],
            'owners' => ['array'],
            'owners.*.external_reference' => ['required', 'string', 'max:191', 'distinct'],
            'owners.*.name' => ['required', 'string', 'max:191'],
            'owners.*.email' => ['nullable', 'email:rfc'],
            'owners.*.role' => ['required'],
        ], [
            'external_reference.required' => 'The external property reference is missing.',
            'external_reference.regex' => sprintf('The external reference ":input" does not match the %s format (e.g. %s).', $adapter->provider()->label(), $adapter->exampleReference()),
            'postcode.required' => 'The postcode is missing.',
            'postcode.regex' => 'The postcode ":input" is not a valid UK postcode.',
            'premise.required' => 'The address has no building number, building name or street.',
            'town.required' => 'The address town is missing.',
            'owners.*.external_reference.required' => 'An owner is missing their external reference.',
            'owners.*.external_reference.distinct' => 'The same owner appears more than once.',
            'owners.*.name.required' => 'An owner has no name.',
            'owners.*.email.email' => 'Owner email ":input" is not a valid email address.',
            'owners.*.role.required' => 'An owner has neither a vendor nor a landlord role.',
        ]);

        return $validator->errors()->all();
    }
}
