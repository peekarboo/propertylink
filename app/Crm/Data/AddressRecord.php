<?php

namespace App\Crm\Data;

/**
 * Provider-neutral representation of an address as delivered by a CRM.
 */
final class AddressRecord
{
    public function __construct(
        public ?string $flatNumber = null,
        public ?string $buildingName = null,
        public ?string $buildingNumber = null,
        public ?string $street = null,
        public ?string $addressLine1 = null,
        public ?string $addressLine2 = null,
        public ?string $addressLine3 = null,
        public ?string $locality = null,
        public ?string $town = null,
        public ?string $county = null,
        public ?string $postcode = null,
        public ?string $uprn = null,
    ) {}

    /** @return array<string, string|null> */
    public function toAttributes(): array
    {
        return [
            'flat_number' => $this->flatNumber,
            'building_name' => $this->buildingName,
            'building_number' => $this->buildingNumber,
            'street' => $this->street,
            'address_line_1' => $this->addressLine1,
            'address_line_2' => $this->addressLine2,
            'address_line_3' => $this->addressLine3,
            'locality' => $this->locality,
            'town' => $this->town,
            'county' => $this->county,
            'postcode' => $this->postcode,
            'uprn' => $this->uprn,
        ];
    }

    /** First line of the premise, as a flat/building/number + street string. */
    public function premise(): string
    {
        return trim(implode(' ', array_filter([$this->buildingNumber, $this->street])));
    }
}
