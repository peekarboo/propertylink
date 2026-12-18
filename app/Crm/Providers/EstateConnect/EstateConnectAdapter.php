<?php

namespace App\Crm\Providers\EstateConnect;

use App\Crm\Data\AddressRecord;
use App\Crm\Data\ApiPage;
use App\Crm\Data\OwnerRecord;
use App\Crm\Data\PropertyRecord;
use App\Crm\Exceptions\CrmApiException;
use App\Crm\Exceptions\MappingException;
use App\Crm\Providers\BaseAdapter;
use App\Crm\Support\CsvReader;
use App\Crm\Support\JsonReader;
use App\Crm\Support\Values;
use App\Enums\CrmProvider;
use App\Enums\OwnerType;
use App\Enums\PropertyStatus;
use App\Enums\PropertyType;
use App\Enums\RentFrequency;
use App\Enums\Tenure;
use App\Models\CrmConnection;

/**
 * EstateConnect: nested camelCase JSON, "EC-PRP-000000" references,
 * structured PAF-style address objects and PascalCase statuses.
 */
class EstateConnectAdapter extends BaseAdapter
{
    public const PAGE_SIZE = 50;

    public const MAX_CSV_OWNERS = 3;

    public const STATUSES = [
        'Appraisal' => PropertyStatus::Valuation,
        'ForSale' => PropertyStatus::ForSale,
        'UnderOffer' => PropertyStatus::UnderOffer,
        'SoldSTC' => PropertyStatus::SoldSubjectToContract,
        'Completed' => PropertyStatus::Sold,
        'ToLet' => PropertyStatus::ToLet,
        'LetAgreed' => PropertyStatus::LetAgreed,
        'Tenanted' => PropertyStatus::Let,
        'Withdrawn' => PropertyStatus::Withdrawn,
    ];

    public const TYPES = [
        'Detached' => PropertyType::Detached,
        'SemiDetached' => PropertyType::SemiDetached,
        'Terraced' => PropertyType::Terraced,
        'EndTerrace' => PropertyType::EndOfTerrace,
        'Bungalow' => PropertyType::Bungalow,
        'Cottage' => PropertyType::Cottage,
        'Flat' => PropertyType::Flat,
        'Maisonette' => PropertyType::Maisonette,
        'Studio' => PropertyType::Studio,
        'Other' => PropertyType::Other,
    ];

    public const TENURES = [
        'Freehold' => Tenure::Freehold,
        'Leasehold' => Tenure::Leasehold,
        'ShareOfFreehold' => Tenure::ShareOfFreehold,
        'Commonhold' => Tenure::Commonhold,
    ];

    public const RENT_FREQUENCIES = [
        'Monthly' => RentFrequency::Monthly,
        'Weekly' => RentFrequency::Weekly,
    ];

    public function provider(): CrmProvider
    {
        return CrmProvider::EstateConnect;
    }

    public function description(): string
    {
        return 'Nested JSON with structured address objects, "EC-PRP-" references and PascalCase statuses. Authenticates with a bearer API key.';
    }

    public function credentialFields(): array
    {
        return [
            ['key' => 'api_key', 'label' => 'API key', 'secret' => true, 'help' => 'Sandbox keys start with "ec_sandbox_".'],
        ];
    }

    public function propertyReferencePattern(): string
    {
        return '/^EC-PRP-\d{6}$/';
    }

    public function exampleReference(): string
    {
        return 'EC-PRP-004521';
    }

    public function statusMap(): array
    {
        return self::STATUSES;
    }

    protected function readJson(string $path): iterable
    {
        foreach (JsonReader::records($path, ['properties']) as $index => $record) {
            yield $index + 1 => is_array($record) ? $record : ['_invalid' => $record];
        }
    }

    /**
     * The CSV export is the same data flattened, with up to three owner column groups.
     */
    protected function readCsv(string $path): iterable
    {
        foreach (CsvReader::rows($path, ['property_id', 'status', 'postcode']) as $line => $row) {
            $owners = [];

            for ($i = 1; $i <= self::MAX_CSV_OWNERS; $i++) {
                if (! ($row["owner{$i}_contact_id"] ?? null) && ! ($row["owner{$i}_surname"] ?? null) && ! ($row["owner{$i}_organisation"] ?? null)) {
                    continue;
                }

                $owners[] = [
                    'contactId' => $row["owner{$i}_contact_id"] ?? null,
                    'roles' => array_values(array_filter(explode(';', (string) ($row["owner{$i}_roles"] ?? '')))),
                    'primary' => $i === 1,
                    'name' => [
                        'title' => $row["owner{$i}_title"] ?? null,
                        'forename' => $row["owner{$i}_forename"] ?? null,
                        'surname' => $row["owner{$i}_surname"] ?? null,
                    ],
                    'organisation' => $row["owner{$i}_organisation"] ?? null,
                    'contact' => [
                        'email' => $row["owner{$i}_email"] ?? null,
                        'phone' => $row["owner{$i}_phone"] ?? null,
                        'mobile' => $row["owner{$i}_mobile"] ?? null,
                    ],
                ];
            }

            yield $line => [
                'propertyId' => $row['property_id'] ?? null,
                'marketing' => [
                    'status' => $row['status'] ?? null,
                    'askingPrice' => ($row['asking_price'] ?? null) !== null ? ['amount' => $row['asking_price'], 'currency' => 'GBP'] : null,
                    'rent' => ($row['rent_amount'] ?? null) !== null ? ['amount' => $row['rent_amount'], 'frequency' => $row['rent_frequency'] ?? null] : null,
                    'listedOn' => $row['listed_on'] ?? null,
                ],
                'address' => [
                    'subBuilding' => $row['sub_building'] ?? null,
                    'buildingName' => $row['building_name'] ?? null,
                    'buildingNumber' => $row['building_number'] ?? null,
                    'thoroughfare' => $row['thoroughfare'] ?? null,
                    'dependentLocality' => $row['dependent_locality'] ?? null,
                    'postTown' => $row['post_town'] ?? null,
                    'county' => $row['county'] ?? null,
                    'postcode' => $row['postcode'] ?? null,
                    'uprn' => $row['uprn'] ?? null,
                ],
                'attributes' => [
                    'type' => $row['type'] ?? null,
                    'bedrooms' => $row['bedrooms'] ?? null,
                    'bathrooms' => $row['bathrooms'] ?? null,
                    'tenure' => $row['tenure'] ?? null,
                ],
                'description' => $row['description'] ?? null,
                'owners' => $owners,
                'audit' => [
                    'createdAt' => $row['created_at'] ?? null,
                    'modifiedAt' => $row['modified_at'] ?? null,
                ],
            ];
        }
    }

    public function referenceOf(array $raw): ?string
    {
        return Values::string($raw['propertyId'] ?? null);
    }

    public function toPropertyRecord(array $raw): PropertyRecord
    {
        if (isset($raw['_invalid'])) {
            throw MappingException::because('The record is not a JSON object.');
        }

        $marketing = (array) ($raw['marketing'] ?? []);
        $address = (array) ($raw['address'] ?? []);
        $attributes = (array) ($raw['attributes'] ?? []);
        $rent = (array) ($marketing['rent'] ?? []);
        $status = Values::string($marketing['status'] ?? null);

        if ($status === null) {
            throw MappingException::because('The marketing status is missing.');
        }

        return new PropertyRecord(
            externalReference: $this->referenceOf($raw),
            address: new AddressRecord(
                flatNumber: $this->flatNumber(Values::string($address['subBuilding'] ?? null)),
                buildingName: Values::string($address['buildingName'] ?? null),
                buildingNumber: Values::string($address['buildingNumber'] ?? null),
                street: Values::string($address['thoroughfare'] ?? null),
                locality: Values::string($address['dependentLocality'] ?? null),
                town: Values::string($address['postTown'] ?? null),
                county: Values::string($address['county'] ?? null),
                postcode: Values::string($address['postcode'] ?? null),
                uprn: Values::string($address['uprn'] ?? null),
            ),
            status: $this->mapStatus($status),
            externalStatus: $status,
            propertyType: $this->mapOptional(self::TYPES, Values::string($attributes['type'] ?? null), 'property type'),
            bedrooms: Values::int($attributes['bedrooms'] ?? null),
            bathrooms: Values::int($attributes['bathrooms'] ?? null),
            tenure: $this->mapOptional(self::TENURES, Values::string($attributes['tenure'] ?? null), 'tenure'),
            askingPrice: Values::money(($marketing['askingPrice'] ?? [])['amount'] ?? null),
            rentalPrice: Values::money($rent['amount'] ?? null),
            rentFrequency: $this->mapOptional(self::RENT_FREQUENCIES, Values::string($rent['frequency'] ?? null), 'rent frequency'),
            summary: Values::string($raw['description'] ?? null),
            listedAt: Values::date($marketing['listedOn'] ?? null, 'Y-m-d'),
            createdAt: Values::date(($raw['audit'] ?? [])['createdAt'] ?? null),
            updatedAt: Values::date(($raw['audit'] ?? [])['modifiedAt'] ?? null),
            owners: array_map(fn ($owner) => $this->owner((array) $owner), array_values((array) ($raw['owners'] ?? []))),
            raw: $raw,
        );
    }

    private function owner(array $owner): OwnerRecord
    {
        $roles = array_map('strtolower', (array) ($owner['roles'] ?? []));
        $organisation = Values::string($owner['organisation'] ?? null);
        $name = (array) ($owner['name'] ?? []);

        return new OwnerRecord(
            externalReference: Values::string($owner['contactId'] ?? null),
            ownerType: $organisation && ! Values::string($name['surname'] ?? null) ? OwnerType::Organisation : OwnerType::Individual,
            title: Values::string($name['title'] ?? null),
            firstName: Values::string($name['forename'] ?? null),
            lastName: Values::string($name['surname'] ?? null),
            organisationName: $organisation,
            email: Values::string(($owner['contact'] ?? [])['email'] ?? null),
            phone: Values::string(($owner['contact'] ?? [])['phone'] ?? null),
            mobile: Values::string(($owner['contact'] ?? [])['mobile'] ?? null),
            isVendor: in_array('vendor', $roles, true),
            isLandlord: in_array('landlord', $roles, true),
            isPrimaryContact: Values::bool($owner['primary'] ?? false),
        );
    }

    /** "Flat 3" -> "3"; anything else ("Penthouse") is kept as written. */
    private function flatNumber(?string $subBuilding): ?string
    {
        return $subBuilding === null ? null : (preg_replace('/^flat\s+/i', '', $subBuilding) ?: null);
    }

    public function fetchPage(CrmConnection $connection, ?string $cursor = null): ApiPage
    {
        $this->requireCredentials($connection, 'api_key');

        $page = max(1, (int) ($cursor ?? 1));

        $body = $this->getJson(
            $this->http($connection)->withToken($this->credential($connection, 'api_key')),
            '/v2/properties',
            ['page' => $page, 'pageSize' => self::PAGE_SIZE],
        );

        if (! isset($body['properties'], $body['pagination']) || ! is_array($body['properties'])) {
            throw new CrmApiException('EstateConnect returned an unexpected response structure.');
        }

        $pagination = (array) $body['pagination'];
        $totalPages = (int) ($pagination['totalPages'] ?? $page);

        return new ApiPage(
            records: array_values($body['properties']),
            nextCursor: $page < $totalPages ? (string) ($page + 1) : null,
            total: isset($pagination['totalItems']) ? (int) $pagination['totalItems'] : null,
        );
    }
}
