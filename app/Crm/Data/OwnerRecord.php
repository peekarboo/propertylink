<?php

namespace App\Crm\Data;

use App\Enums\OwnerType;

/**
 * An owner as supplied by a CRM, together with their role(s) for the property it was attached to.
 */
final class OwnerRecord
{
    public function __construct(
        public ?string $externalReference,
        public OwnerType $ownerType = OwnerType::Individual,
        public ?string $title = null,
        public ?string $firstName = null,
        public ?string $lastName = null,
        public ?string $organisationName = null,
        public ?string $email = null,
        public ?string $phone = null,
        public ?string $mobile = null,
        public bool $isVendor = false,
        public bool $isLandlord = false,
        public bool $isPrimaryContact = false,
    ) {}

    /** @return array<string, mixed> */
    public function toAttributes(): array
    {
        return [
            'owner_type' => $this->ownerType,
            'title' => $this->title,
            'first_name' => $this->firstName,
            'last_name' => $this->lastName,
            'organisation_name' => $this->organisationName,
            'email' => $this->email,
            'phone' => $this->phone,
            'mobile' => $this->mobile,
        ];
    }

    public function displayName(): string
    {
        return $this->ownerType === OwnerType::Organisation
            ? (string) $this->organisationName
            : trim(implode(' ', array_filter([$this->title, $this->firstName, $this->lastName])));
    }
}
