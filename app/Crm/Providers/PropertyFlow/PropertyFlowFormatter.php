<?php

namespace App\Crm\Providers\PropertyFlow;

use App\Crm\Contracts\CrmSampleFormatter;
use App\Crm\Data\OwnerRecord;
use App\Crm\Data\PropertyRecord;
use App\Support\Postcode;

class PropertyFlowFormatter implements CrmSampleFormatter
{
    public function propertyReference(int $sequence): string
    {
        return (string) (1000000 + $sequence);
    }

    public function ownerReference(int $sequence): string
    {
        return (string) (70000 + $sequence);
    }

    public function toNative(PropertyRecord $record): array
    {
        $a = $record->address;
        $isLetting = $record->status?->isLettings() || ($record->rentalPrice !== null && $record->askingPrice === null);
        $statusKey = array_search($record->status, PropertyFlowAdapter::STATUSES, true) ?: null;
        $status = $statusKey && str_contains($statusKey, '/') ? explode('/', $statusKey)[1] : $statusKey;

        $contact = fn (OwnerRecord $o) => [
            'contact_id' => is_numeric($o->externalReference) ? (int) $o->externalReference : $o->externalReference,
            'salutation' => $o->title,
            'forename' => $o->firstName,
            'surname' => $o->lastName,
            'company_name' => $o->organisationName,
            'email_address' => $o->email,
            'tel_home' => $o->phone,
            'tel_mobile' => $o->mobile,
            'is_primary' => $o->isPrimaryContact,
        ];

        return [
            'listing_id' => is_numeric($record->externalReference) ? (int) $record->externalReference : $record->externalReference,
            'transaction_type' => $isLetting ? 'LETTING' : 'SALE',
            'status' => $status,
            'price' => $isLetting ? $record->rentalPrice : $record->askingPrice,
            'price_frequency' => $isLetting ? (array_search($record->rentFrequency, PropertyFlowAdapter::RENT_FREQUENCIES, true) ?: 'PCM') : null,
            'prop_type' => array_search($record->propertyType, PropertyFlowAdapter::TYPES, true) ?: null,
            'beds' => $record->bedrooms,
            'baths' => $record->bathrooms,
            'tenure_type' => array_search($record->tenure, PropertyFlowAdapter::TENURES, true) ?: null,
            'addr_flat' => $a->flatNumber,
            'addr_house_name' => $a->buildingName,
            'addr_house_no' => $a->buildingNumber,
            'addr_street' => $a->street,
            'addr_locality' => $a->locality,
            'addr_town' => $a->town,
            'addr_county' => $a->county,
            'addr_postcode' => Postcode::normalise($a->postcode),
            'uprn' => $a->uprn !== null && ctype_digit($a->uprn) ? (int) $a->uprn : $a->uprn,
            'summary' => $record->summary,
            'date_listed' => $record->listedAt?->format('Y-m-d'),
            'date_created' => $record->createdAt?->format('Y-m-d H:i:s'),
            'date_updated' => $record->updatedAt?->format('Y-m-d H:i:s'),
            'vendors' => array_values(array_map($contact, array_filter($record->owners, fn ($o) => $o->isVendor))),
            'landlords' => array_values(array_map($contact, array_filter($record->owners, fn ($o) => $o->isLandlord))),
        ];
    }

    public function toJsonDocument(array $records): array
    {
        return [
            'data' => array_map(fn ($r) => $this->toNative($r), $records),
            'meta' => ['count' => count($records), 'format' => 'propertyflow.listings.v3'],
        ];
    }

    public function toCsvRows(array $records): array
    {
        $rows = [];

        foreach ($records as $record) {
            $native = $this->toNative($record);
            $listing = array_intersect_key($native, array_flip(PropertyFlowAdapter::LISTING_FIELDS));
            $contacts = [
                ...array_map(fn ($c) => ['contact_role' => 'VENDOR'] + $c, $native['vendors']),
                ...array_map(fn ($c) => ['contact_role' => 'LANDLORD'] + $c, $native['landlords']),
            ];

            if (! $contacts) {
                $contacts[] = ['contact_role' => null] + array_fill_keys(PropertyFlowAdapter::CONTACT_FIELDS, null);
            }

            foreach ($contacts as $contact) {
                $contact['is_primary'] = $contact['is_primary'] === null ? null : ($contact['is_primary'] ? 'Y' : 'N');
                $rows[] = $listing + $contact;
            }
        }

        return $rows;
    }
}
