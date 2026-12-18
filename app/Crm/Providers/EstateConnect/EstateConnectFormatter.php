<?php

namespace App\Crm\Providers\EstateConnect;

use App\Crm\Contracts\CrmSampleFormatter;
use App\Crm\Data\OwnerRecord;
use App\Crm\Data\PropertyRecord;
use App\Enums\OwnerType;

class EstateConnectFormatter implements CrmSampleFormatter
{
    public function propertyReference(int $sequence): string
    {
        return sprintf('EC-PRP-%06d', $sequence);
    }

    public function ownerReference(int $sequence): string
    {
        return sprintf('EC-CON-%06d', $sequence);
    }

    public function toNative(PropertyRecord $record): array
    {
        $a = $record->address;

        return [
            'propertyId' => $record->externalReference,
            'marketing' => [
                'status' => array_search($record->status, EstateConnectAdapter::STATUSES, true) ?: null,
                'department' => $record->status?->isLettings() ? 'Lettings' : 'Sales',
                'askingPrice' => $record->askingPrice !== null ? ['amount' => $record->askingPrice, 'currency' => 'GBP'] : null,
                'rent' => $record->rentalPrice !== null ? [
                    'amount' => $record->rentalPrice,
                    'frequency' => array_search($record->rentFrequency, EstateConnectAdapter::RENT_FREQUENCIES, true) ?: null,
                ] : null,
                'listedOn' => $record->listedAt?->format('Y-m-d'),
            ],
            'address' => [
                'subBuilding' => $a->flatNumber !== null ? (ctype_digit(substr($a->flatNumber, 0, 1)) ? 'Flat '.$a->flatNumber : $a->flatNumber) : null,
                'buildingName' => $a->buildingName,
                'buildingNumber' => $a->buildingNumber,
                'thoroughfare' => $a->street,
                'dependentLocality' => $a->locality,
                'postTown' => $a->town,
                'county' => $a->county,
                'postcode' => $a->postcode,
                'uprn' => $a->uprn,
            ],
            'attributes' => [
                'type' => array_search($record->propertyType, EstateConnectAdapter::TYPES, true) ?: null,
                'bedrooms' => $record->bedrooms,
                'bathrooms' => $record->bathrooms,
                'tenure' => array_search($record->tenure, EstateConnectAdapter::TENURES, true) ?: null,
            ],
            'description' => $record->summary,
            'owners' => array_map(fn (OwnerRecord $o) => [
                'contactId' => $o->externalReference,
                'roles' => array_values(array_filter([$o->isVendor ? 'Vendor' : null, $o->isLandlord ? 'Landlord' : null])),
                'primary' => $o->isPrimaryContact,
                'name' => $o->ownerType === OwnerType::Individual
                    ? ['title' => $o->title, 'forename' => $o->firstName, 'surname' => $o->lastName]
                    : null,
                'organisation' => $o->organisationName,
                'contact' => ['email' => $o->email, 'phone' => $o->phone, 'mobile' => $o->mobile],
            ], $record->owners),
            'audit' => [
                'createdAt' => $record->createdAt?->toIso8601ZuluString(),
                'modifiedAt' => $record->updatedAt?->toIso8601ZuluString(),
            ],
        ];
    }

    public function toJsonDocument(array $records): array
    {
        return [
            'provider' => 'EstateConnect',
            'schemaVersion' => '2.1',
            'properties' => array_map(fn ($r) => $this->toNative($r), $records),
        ];
    }

    public function toCsvRows(array $records): array
    {
        return array_map(function (PropertyRecord $record) {
            $n = $this->toNative($record);
            $row = [
                'property_id' => $n['propertyId'],
                'status' => $n['marketing']['status'],
                'asking_price' => $n['marketing']['askingPrice']['amount'] ?? null,
                'rent_amount' => $n['marketing']['rent']['amount'] ?? null,
                'rent_frequency' => $n['marketing']['rent']['frequency'] ?? null,
                'listed_on' => $n['marketing']['listedOn'],
                'sub_building' => $n['address']['subBuilding'],
                'building_name' => $n['address']['buildingName'],
                'building_number' => $n['address']['buildingNumber'],
                'thoroughfare' => $n['address']['thoroughfare'],
                'dependent_locality' => $n['address']['dependentLocality'],
                'post_town' => $n['address']['postTown'],
                'county' => $n['address']['county'],
                'postcode' => $n['address']['postcode'],
                'uprn' => $n['address']['uprn'],
                'type' => $n['attributes']['type'],
                'bedrooms' => $n['attributes']['bedrooms'],
                'bathrooms' => $n['attributes']['bathrooms'],
                'tenure' => $n['attributes']['tenure'],
                'description' => $n['description'],
                'created_at' => $n['audit']['createdAt'],
                'modified_at' => $n['audit']['modifiedAt'],
            ];

            for ($i = 1; $i <= EstateConnectAdapter::MAX_CSV_OWNERS; $i++) {
                $o = $n['owners'][$i - 1] ?? null;
                $row += [
                    "owner{$i}_contact_id" => $o['contactId'] ?? null,
                    "owner{$i}_roles" => $o ? implode(';', $o['roles']) : null,
                    "owner{$i}_title" => $o['name']['title'] ?? null,
                    "owner{$i}_forename" => $o['name']['forename'] ?? null,
                    "owner{$i}_surname" => $o['name']['surname'] ?? null,
                    "owner{$i}_organisation" => $o['organisation'] ?? null,
                    "owner{$i}_email" => $o['contact']['email'] ?? null,
                    "owner{$i}_phone" => $o['contact']['phone'] ?? null,
                    "owner{$i}_mobile" => $o['contact']['mobile'] ?? null,
                ];
            }

            return $row;
        }, $records);
    }
}
