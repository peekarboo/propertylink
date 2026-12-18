<?php

namespace App\Crm\Providers\RealtyBase;

use App\Crm\Contracts\CrmSampleFormatter;
use App\Crm\Data\OwnerRecord;
use App\Crm\Data\PropertyRecord;
use Ramsey\Uuid\Uuid;

class RealtyBaseFormatter implements CrmSampleFormatter
{
    public function propertyReference(int $sequence): string
    {
        return strtoupper(Uuid::uuid5(Uuid::NAMESPACE_URL, 'https://realtybase.example/property/'.$sequence)->toString());
    }

    public function ownerReference(int $sequence): string
    {
        return strtoupper(Uuid::uuid5(Uuid::NAMESPACE_URL, 'https://realtybase.example/client/'.$sequence)->toString());
    }

    public function toNative(PropertyRecord $record): array
    {
        $a = $record->address;
        $isLetting = $record->status?->isLettings() || ($record->rentalPrice !== null && $record->askingPrice === null);
        $statusKey = (string) (array_search($record->status, RealtyBaseAdapter::STATUSES, true) ?? '');
        $statusCode = str_contains($statusKey, ':') ? (int) explode(':', $statusKey)[1] : ($statusKey === '' ? null : (int) $statusKey);

        $lines = [];

        if ($a->flatNumber !== null || $a->buildingName !== null) {
            $lines[] = implode(', ', array_filter([$a->flatNumber !== null ? 'Flat '.$a->flatNumber : null, $a->buildingName]));
        }

        if ($premise = $a->premise()) {
            $lines[] = $premise;
        }

        return [
            'PropertyGuid' => $record->externalReference ? '{'.$record->externalReference.'}' : null,
            'Department' => $isLetting ? 'L' : 'S',
            'StatusCode' => $statusCode,
            'StatusText' => $record->status?->label(),
            'AddressLines' => $lines,
            'District' => $a->locality,
            'Town' => $a->town,
            'County' => $a->county,
            'Postcode' => $a->postcode,
            'UPRN' => $a->uprn,
            'PropertyCategory' => array_search($record->propertyType, RealtyBaseAdapter::TYPES, true) ?: null,
            'Beds' => $record->bedrooms !== null ? (string) $record->bedrooms : null,
            'Baths' => $record->bathrooms !== null ? (string) $record->bathrooms : null,
            'Tenure' => array_search($record->tenure, RealtyBaseAdapter::TENURES, true) ?: null,
            'AskingPrice' => $isLetting || $record->askingPrice === null ? null : number_format($record->askingPrice, 2, '.', ''),
            'Rent' => $isLetting && $record->rentalPrice !== null ? number_format($record->rentalPrice, 2, '.', '') : null,
            'RentPeriod' => $isLetting ? (array_search($record->rentFrequency, RealtyBaseAdapter::RENT_FREQUENCIES, true) ?: 'M') : null,
            'Narrative' => $record->summary,
            'DateOnMarket' => $record->listedAt?->format('d/m/Y'),
            'Created' => $record->createdAt?->format('d/m/Y H:i'),
            'LastModified' => $record->updatedAt?->format('d/m/Y H:i'),
            'Clients' => array_map(fn (OwnerRecord $o) => [
                'ClientGuid' => $o->externalReference ? '{'.$o->externalReference.'}' : null,
                'FullName' => $o->ownerType->value === 'individual' ? $o->displayName() : null,
                'CompanyName' => $o->organisationName,
                'Email' => $o->email,
                'Telephone' => $o->phone,
                'Mobile' => $o->mobile,
                'Relationship' => implode('/', array_filter([$o->isVendor ? 'Vendor' : null, $o->isLandlord ? 'Landlord' : null])),
                'PrimaryContact' => $o->isPrimaryContact ? 'Y' : 'N',
            ], $record->owners),
        ];
    }

    public function toJsonDocument(array $records): array
    {
        return [
            '@odata.context' => 'https://realtybase.example/odata/$metadata#Properties',
            'value' => array_map(fn ($r) => $this->toNative($r), $records),
        ];
    }

    public function toCsvRows(array $records): array
    {
        $join = fn (array $clients, string $key) => $clients ? implode(RealtyBaseAdapter::CSV_SEPARATOR, array_map(fn ($c) => (string) ($c[$key] ?? ''), $clients)) : null;

        return array_map(function (PropertyRecord $record) use ($join) {
            $n = $this->toNative($record);

            return [
                'PropertyGuid' => $n['PropertyGuid'],
                'Department' => $n['Department'],
                'StatusCode' => $n['StatusCode'],
                'Address' => implode(', ', $n['AddressLines']),
                'District' => $n['District'],
                'Town' => $n['Town'],
                'County' => $n['County'],
                'Postcode' => $n['Postcode'],
                'UPRN' => $n['UPRN'],
                'PropertyCategory' => $n['PropertyCategory'],
                'Beds' => $n['Beds'],
                'Baths' => $n['Baths'],
                'Tenure' => $n['Tenure'],
                'AskingPrice' => $n['AskingPrice'],
                'Rent' => $n['Rent'],
                'RentPeriod' => $n['RentPeriod'],
                'Narrative' => $n['Narrative'],
                'DateOnMarket' => $n['DateOnMarket'],
                'Created' => $n['Created'],
                'LastModified' => $n['LastModified'],
                'ClientGuids' => $join($n['Clients'], 'ClientGuid'),
                'ClientNames' => $join($n['Clients'], 'FullName'),
                'ClientCompanies' => $join($n['Clients'], 'CompanyName'),
                'ClientEmails' => $join($n['Clients'], 'Email'),
                'ClientPhones' => $join($n['Clients'], 'Telephone'),
                'ClientRelationships' => $join($n['Clients'], 'Relationship'),
            ];
        }, $records);
    }
}
