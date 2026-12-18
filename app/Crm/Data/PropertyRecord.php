<?php

namespace App\Crm\Data;

use App\Enums\PropertyStatus;
use App\Enums\PropertyType;
use App\Enums\RentFrequency;
use App\Enums\Tenure;
use Carbon\CarbonImmutable;

/**
 * The platform's internal, provider-neutral shape for one property listing.
 * Every CRM adapter converts its own format into this record.
 */
final class PropertyRecord
{
    /**
     * @param  list<OwnerRecord>  $owners
     * @param  array<string, mixed>  $raw  The original source record, retained for traceability.
     */
    public function __construct(
        public ?string $externalReference,
        public AddressRecord $address,
        public ?PropertyStatus $status,
        public ?string $externalStatus = null,
        public ?PropertyType $propertyType = null,
        public ?int $bedrooms = null,
        public ?int $bathrooms = null,
        public ?Tenure $tenure = null,
        public ?int $askingPrice = null,
        public ?int $rentalPrice = null,
        public ?RentFrequency $rentFrequency = null,
        public ?string $summary = null,
        public ?CarbonImmutable $listedAt = null,
        public ?CarbonImmutable $createdAt = null,
        public ?CarbonImmutable $updatedAt = null,
        public array $owners = [],
        public array $raw = [],
    ) {}

    /** @return array<string, mixed> */
    public function toPropertyAttributes(): array
    {
        return [
            'external_reference' => $this->externalReference,
            'property_type' => $this->propertyType,
            'bedrooms' => $this->bedrooms,
            'bathrooms' => $this->bathrooms,
            'tenure' => $this->tenure,
            'asking_price' => $this->askingPrice,
            'rental_price' => $this->rentalPrice,
            'rent_frequency' => $this->rentFrequency,
            'status' => $this->status,
            'external_status' => $this->externalStatus,
            'summary' => $this->summary,
            'listed_at' => $this->listedAt,
            'external_created_at' => $this->createdAt,
            'external_updated_at' => $this->updatedAt,
        ];
    }
}
