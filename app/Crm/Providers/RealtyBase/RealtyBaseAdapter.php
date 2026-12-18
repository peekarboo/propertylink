<?php

namespace App\Crm\Providers\RealtyBase;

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
 * RealtyBase: a legacy, OData-style API. PascalCase fields, braced GUID references,
 * free-text address lines, numeric status codes qualified by department,
 * UK-format dates and single "FullName" contact names.
 */
class RealtyBaseAdapter extends BaseAdapter
{
    public const PAGE_SIZE = 50;

    public const STATUSES = [
        '0' => PropertyStatus::Valuation,
        'S:1' => PropertyStatus::ForSale,
        '2' => PropertyStatus::UnderOffer,
        '3' => PropertyStatus::SoldSubjectToContract,
        '4' => PropertyStatus::Sold,
        'L:1' => PropertyStatus::ToLet,
        '5' => PropertyStatus::LetAgreed,
        '6' => PropertyStatus::Let,
        '7' => PropertyStatus::Withdrawn,
    ];

    public const TYPES = [
        'House - Detached' => PropertyType::Detached,
        'House - Semi-Detached' => PropertyType::SemiDetached,
        'House - Terraced' => PropertyType::Terraced,
        'House - End Terrace' => PropertyType::EndOfTerrace,
        'Bungalow' => PropertyType::Bungalow,
        'Cottage' => PropertyType::Cottage,
        'Flat' => PropertyType::Flat,
        'Maisonette' => PropertyType::Maisonette,
        'Studio' => PropertyType::Studio,
        'Other' => PropertyType::Other,
    ];

    public const TENURES = [
        'F' => Tenure::Freehold,
        'L' => Tenure::Leasehold,
        'S' => Tenure::ShareOfFreehold,
        'C' => Tenure::Commonhold,
    ];

    public const RENT_FREQUENCIES = [
        'M' => RentFrequency::Monthly,
        'W' => RentFrequency::Weekly,
    ];

    public const CSV_SEPARATOR = '|';

    public function provider(): CrmProvider
    {
        return CrmProvider::RealtyBase;
    }

    public function description(): string
    {
        return 'Legacy OData-style API with braced GUID references, free-text address lines, numeric status codes and UK date formats. Authenticates with HTTP Basic credentials.';
    }

    public function credentialFields(): array
    {
        return [
            ['key' => 'username', 'label' => 'Username', 'secret' => false],
            ['key' => 'password', 'label' => 'Password', 'secret' => true, 'help' => 'Sandbox passwords start with "rb-sandbox-".'],
        ];
    }

    public function propertyReferencePattern(): string
    {
        return '/^[0-9A-F]{8}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{12}$/';
    }

    public function exampleReference(): string
    {
        return '{9B2F4C1E-5A7D-4E21-8C3B-0D6E1F2A3B4C}';
    }

    public function statusMap(): array
    {
        return self::STATUSES;
    }

    protected function readJson(string $path): iterable
    {
        foreach (JsonReader::records($path, ['value']) as $index => $record) {
            yield $index + 1 => is_array($record) ? $record : ['_invalid' => $record];
        }
    }

    /**
     * The CSV export holds the premise as one comma-separated "Address" column and
     * clients as pipe-separated, position-aligned columns.
     */
    protected function readCsv(string $path): iterable
    {
        foreach (CsvReader::rows($path, ['PropertyGuid', 'Department', 'StatusCode', 'Postcode']) as $line => $row) {
            $split = fn (string $column) => ($row[$column] ?? null) === null ? [] : explode(self::CSV_SEPARATOR, $row[$column]);
            $guids = $split('ClientGuids');
            $clients = [];

            foreach ($guids as $i => $guid) {
                $clients[] = [
                    'ClientGuid' => $guid,
                    'FullName' => $split('ClientNames')[$i] ?? null,
                    'CompanyName' => $split('ClientCompanies')[$i] ?? null,
                    'Email' => $split('ClientEmails')[$i] ?? null,
                    'Telephone' => $split('ClientPhones')[$i] ?? null,
                    'Relationship' => $split('ClientRelationships')[$i] ?? null,
                    'PrimaryContact' => $i === 0 ? 'Y' : 'N',
                ];
            }

            yield $line => [
                'PropertyGuid' => $row['PropertyGuid'] ?? null,
                'Department' => $row['Department'] ?? null,
                'StatusCode' => $row['StatusCode'] ?? null,
                'AddressLines' => array_values(array_filter(array_map('trim', explode(',', (string) ($row['Address'] ?? ''))))),
                'District' => $row['District'] ?? null,
                'Town' => $row['Town'] ?? null,
                'County' => $row['County'] ?? null,
                'Postcode' => $row['Postcode'] ?? null,
                'UPRN' => $row['UPRN'] ?? null,
                'PropertyCategory' => $row['PropertyCategory'] ?? null,
                'Beds' => $row['Beds'] ?? null,
                'Baths' => $row['Baths'] ?? null,
                'Tenure' => $row['Tenure'] ?? null,
                'AskingPrice' => $row['AskingPrice'] ?? null,
                'Rent' => $row['Rent'] ?? null,
                'RentPeriod' => $row['RentPeriod'] ?? null,
                'Narrative' => $row['Narrative'] ?? null,
                'DateOnMarket' => $row['DateOnMarket'] ?? null,
                'Created' => $row['Created'] ?? null,
                'LastModified' => $row['LastModified'] ?? null,
                'Clients' => $clients,
            ];
        }
    }

    public function referenceOf(array $raw): ?string
    {
        return static::normaliseGuid($raw['PropertyGuid'] ?? null);
    }

    public static function normaliseGuid(mixed $value): ?string
    {
        $value = Values::string($value);

        return $value === null ? null : strtoupper(trim($value, '{} '));
    }

    public function toPropertyRecord(array $raw): PropertyRecord
    {
        if (isset($raw['_invalid'])) {
            throw MappingException::because('The record is not a JSON object.');
        }

        $department = strtoupper((string) Values::string($raw['Department'] ?? null));
        $code = Values::string($raw['StatusCode'] ?? null);

        if (! in_array($department, ['S', 'L'], true)) {
            throw MappingException::because('Department must be "S" (sales) or "L" (lettings).');
        }

        if ($code === null) {
            throw MappingException::because('The status code is missing.');
        }

        $isLetting = $department === 'L';

        return new PropertyRecord(
            externalReference: $this->referenceOf($raw),
            address: $this->parseAddress($raw),
            status: $this->mapStatus($code === '1' ? $department.':1' : $code),
            externalStatus: $department.':'.$code,
            propertyType: $this->mapOptional(self::TYPES, Values::string($raw['PropertyCategory'] ?? null), 'PropertyCategory'),
            bedrooms: Values::int($raw['Beds'] ?? null),
            bathrooms: Values::int($raw['Baths'] ?? null),
            tenure: $this->mapOptional(self::TENURES, strtoupper((string) Values::string($raw['Tenure'] ?? null)) ?: null, 'Tenure'),
            askingPrice: $isLetting ? null : Values::money($raw['AskingPrice'] ?? null),
            rentalPrice: $isLetting ? Values::money($raw['Rent'] ?? null) : null,
            rentFrequency: $isLetting ? ($this->mapOptional(self::RENT_FREQUENCIES, strtoupper((string) Values::string($raw['RentPeriod'] ?? null)) ?: null, 'RentPeriod') ?? RentFrequency::Monthly) : null,
            summary: Values::string($raw['Narrative'] ?? null),
            listedAt: Values::date($raw['DateOnMarket'] ?? null, 'd/m/Y'),
            createdAt: Values::date($raw['Created'] ?? null, 'd/m/Y H:i'),
            updatedAt: Values::date($raw['LastModified'] ?? null, 'd/m/Y H:i'),
            owners: array_map(fn ($client) => $this->owner((array) $client), array_values((array) ($raw['Clients'] ?? []))),
            raw: $raw,
        );
    }

    /**
     * Break free-text premise lines ("Flat 4", "Rose Court", "22 Elm Road") into
     * flat, building name, building number and street.
     */
    public function parseAddress(array $raw): AddressRecord
    {
        $tokens = [];

        foreach ((array) ($raw['AddressLines'] ?? []) as $line) {
            foreach (explode(',', (string) $line) as $token) {
                if (($token = trim($token)) !== '') {
                    $tokens[] = $token;
                }
            }
        }

        $flat = $buildingName = $buildingNumber = $street = null;
        $remaining = [];

        foreach ($tokens as $token) {
            if ($flat === null && preg_match('/^(?:flat|apartment|apt\.?)\s+(\S+)$/i', $token, $m)) {
                $flat = $m[1];
            } elseif ($street === null && preg_match('/^(\d+[A-Za-z]?(?:-\d+[A-Za-z]?)?)\s+(.+)$/', $token, $m)) {
                [$buildingNumber, $street] = [$m[1], $m[2]];
            } else {
                $remaining[] = $token;
            }
        }

        if ($street === null && $remaining) {
            $street = array_pop($remaining);
        }

        if ($remaining) {
            $buildingName = implode(', ', $remaining);
        }

        return new AddressRecord(
            flatNumber: $flat,
            buildingName: $buildingName,
            buildingNumber: $buildingNumber,
            street: $street,
            locality: Values::string($raw['District'] ?? null),
            town: Values::string($raw['Town'] ?? null),
            county: Values::string($raw['County'] ?? null),
            postcode: Values::string($raw['Postcode'] ?? null),
            uprn: Values::string($raw['UPRN'] ?? null),
        );
    }

    private function owner(array $client): OwnerRecord
    {
        $relationship = strtolower((string) Values::string($client['Relationship'] ?? null));
        $company = Values::string($client['CompanyName'] ?? null);
        $fullName = Values::string($client['FullName'] ?? null);
        $name = Values::splitName($fullName);

        return new OwnerRecord(
            externalReference: static::normaliseGuid($client['ClientGuid'] ?? null),
            ownerType: $company && ! $fullName ? OwnerType::Organisation : OwnerType::Individual,
            title: $name['title'],
            firstName: $name['first_name'],
            lastName: $name['last_name'],
            organisationName: $company,
            email: Values::string($client['Email'] ?? null),
            phone: Values::string($client['Telephone'] ?? null),
            mobile: Values::string($client['Mobile'] ?? null),
            isVendor: str_contains($relationship, 'vendor'),
            isLandlord: str_contains($relationship, 'landlord'),
            isPrimaryContact: strtoupper((string) ($client['PrimaryContact'] ?? '')) === 'Y',
        );
    }

    public function fetchPage(CrmConnection $connection, ?string $cursor = null): ApiPage
    {
        $this->requireCredentials($connection, 'username', 'password');

        $skip = max(0, (int) ($cursor ?? 0));

        $body = $this->getJson(
            $this->http($connection)->withBasicAuth($this->credential($connection, 'username'), $this->credential($connection, 'password')),
            '/odata/Properties',
            ['$top' => self::PAGE_SIZE, '$skip' => $skip, '$count' => 'true'],
        );

        if (! isset($body['value']) || ! is_array($body['value'])) {
            throw new CrmApiException('RealtyBase returned an unexpected response structure.');
        }

        $next = null;

        if ($nextLink = Values::string($body['@odata.nextLink'] ?? null)) {
            parse_str((string) parse_url($nextLink, PHP_URL_QUERY), $query);
            $next = isset($query['$skip']) ? (string) (int) $query['$skip'] : null;
        }

        return new ApiPage(
            records: array_values($body['value']),
            nextCursor: $next,
            total: isset($body['@odata.count']) ? (int) $body['@odata.count'] : null,
        );
    }
}
