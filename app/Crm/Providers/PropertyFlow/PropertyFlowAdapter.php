<?php

namespace App\Crm\Providers\PropertyFlow;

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
 * PropertyFlow: flat snake_case records, integer identifiers, unspaced postcodes,
 * SCREAMING_SNAKE statuses whose meaning depends on the transaction type, and
 * separate "vendors" / "landlords" contact lists.
 */
class PropertyFlowAdapter extends BaseAdapter
{
    public const PAGE_SIZE = 50;

    public const STATUSES = [
        'VALUATION' => PropertyStatus::Valuation,
        'SALE/AVAILABLE' => PropertyStatus::ForSale,
        'UNDER_OFFER' => PropertyStatus::UnderOffer,
        'SSTC' => PropertyStatus::SoldSubjectToContract,
        'COMPLETED' => PropertyStatus::Sold,
        'LETTING/AVAILABLE' => PropertyStatus::ToLet,
        'LET_AGREED' => PropertyStatus::LetAgreed,
        'TENANTED' => PropertyStatus::Let,
        'WITHDRAWN' => PropertyStatus::Withdrawn,
    ];

    public const TYPES = [
        'HOUSE_DETACHED' => PropertyType::Detached,
        'HOUSE_SEMI' => PropertyType::SemiDetached,
        'HOUSE_TERRACED' => PropertyType::Terraced,
        'HOUSE_END_TERRACE' => PropertyType::EndOfTerrace,
        'BUNGALOW' => PropertyType::Bungalow,
        'COTTAGE' => PropertyType::Cottage,
        'FLAT' => PropertyType::Flat,
        'MAISONETTE' => PropertyType::Maisonette,
        'STUDIO' => PropertyType::Studio,
        'OTHER' => PropertyType::Other,
    ];

    public const TENURES = [
        'FREEHOLD' => Tenure::Freehold,
        'LEASEHOLD' => Tenure::Leasehold,
        'SHARE_OF_FREEHOLD' => Tenure::ShareOfFreehold,
        'COMMONHOLD' => Tenure::Commonhold,
    ];

    public const RENT_FREQUENCIES = [
        'PCM' => RentFrequency::Monthly,
        'PW' => RentFrequency::Weekly,
    ];

    public const LISTING_FIELDS = [
        'listing_id', 'transaction_type', 'status', 'price', 'price_frequency', 'prop_type', 'beds', 'baths',
        'tenure_type', 'addr_flat', 'addr_house_name', 'addr_house_no', 'addr_street', 'addr_locality',
        'addr_town', 'addr_county', 'addr_postcode', 'uprn', 'summary', 'date_listed', 'date_created', 'date_updated',
    ];

    public const CONTACT_FIELDS = [
        'contact_id', 'salutation', 'forename', 'surname', 'company_name', 'email_address', 'tel_home', 'tel_mobile', 'is_primary',
    ];

    public function provider(): CrmProvider
    {
        return CrmProvider::PropertyFlow;
    }

    public function description(): string
    {
        return 'Flat snake_case records with integer listing IDs, unspaced postcodes and transaction-dependent statuses. Authenticates with an API key and agency ID header pair.';
    }

    public function credentialFields(): array
    {
        return [
            ['key' => 'agency_id', 'label' => 'Agency ID', 'secret' => false, 'help' => 'Numeric agency identifier.'],
            ['key' => 'api_key', 'label' => 'API key', 'secret' => true, 'help' => 'Sandbox keys start with "pf_test_".'],
        ];
    }

    public function propertyReferencePattern(): string
    {
        return '/^\d{5,9}$/';
    }

    public function exampleReference(): string
    {
        return '1004521';
    }

    public function statusMap(): array
    {
        return self::STATUSES;
    }

    protected function readJson(string $path): iterable
    {
        foreach (JsonReader::records($path, ['data', 'listings']) as $index => $record) {
            yield $index + 1 => is_array($record) ? $record : ['_invalid' => $record];
        }
    }

    /**
     * The CSV export has one row per listing/contact pair, so listings repeat
     * across rows and are grouped back together here.
     */
    protected function readCsv(string $path): iterable
    {
        $listings = [];
        $firstLine = [];

        foreach (CsvReader::rows($path, ['listing_id', 'transaction_type', 'status', 'addr_postcode']) as $line => $row) {
            $key = $row['listing_id'] ?? '__line_'.$line;

            if (! isset($listings[$key])) {
                $listings[$key] = array_intersect_key($row, array_flip(self::LISTING_FIELDS)) + ['vendors' => [], 'landlords' => []];
                $firstLine[$key] = $line;
            }

            $role = strtoupper((string) ($row['contact_role'] ?? ''));

            if (($row['contact_id'] ?? null) !== null && in_array($role, ['VENDOR', 'LANDLORD'], true)) {
                $listings[$key][$role === 'VENDOR' ? 'vendors' : 'landlords'][] = array_intersect_key($row, array_flip(self::CONTACT_FIELDS));
            }
        }

        foreach ($listings as $key => $listing) {
            yield $firstLine[$key] => $listing;
        }
    }

    public function referenceOf(array $raw): ?string
    {
        return Values::string($raw['listing_id'] ?? null);
    }

    public function toPropertyRecord(array $raw): PropertyRecord
    {
        if (isset($raw['_invalid'])) {
            throw MappingException::because('The record is not a JSON object.');
        }

        $transaction = strtoupper((string) Values::string($raw['transaction_type'] ?? null));
        $status = strtoupper((string) Values::string($raw['status'] ?? null));

        if (! in_array($transaction, ['SALE', 'LETTING'], true)) {
            throw MappingException::because('transaction_type must be SALE or LETTING.');
        }

        if ($status === '') {
            throw MappingException::because('The status is missing.');
        }

        $isLetting = $transaction === 'LETTING';
        $price = Values::money($raw['price'] ?? null);

        return new PropertyRecord(
            externalReference: $this->referenceOf($raw),
            address: new AddressRecord(
                flatNumber: Values::string($raw['addr_flat'] ?? null),
                buildingName: Values::string($raw['addr_house_name'] ?? null),
                buildingNumber: Values::string($raw['addr_house_no'] ?? null),
                street: Values::string($raw['addr_street'] ?? null),
                locality: Values::string($raw['addr_locality'] ?? null),
                town: Values::string($raw['addr_town'] ?? null),
                county: Values::string($raw['addr_county'] ?? null),
                postcode: Values::string($raw['addr_postcode'] ?? null),
                uprn: Values::string($raw['uprn'] ?? null),
            ),
            status: $this->mapStatus($status === 'AVAILABLE' ? $transaction.'/AVAILABLE' : $status),
            externalStatus: $transaction.':'.$status,
            propertyType: $this->mapOptional(self::TYPES, Values::string($raw['prop_type'] ?? null), 'prop_type'),
            bedrooms: Values::int($raw['beds'] ?? null),
            bathrooms: Values::int($raw['baths'] ?? null),
            tenure: $this->mapOptional(self::TENURES, Values::string($raw['tenure_type'] ?? null), 'tenure_type'),
            askingPrice: $isLetting ? null : $price,
            rentalPrice: $isLetting ? $price : null,
            rentFrequency: $isLetting ? ($this->mapOptional(self::RENT_FREQUENCIES, strtoupper((string) Values::string($raw['price_frequency'] ?? null)) ?: null, 'price_frequency') ?? RentFrequency::Monthly) : null,
            summary: Values::string($raw['summary'] ?? null),
            listedAt: Values::date($raw['date_listed'] ?? null, 'Y-m-d'),
            createdAt: Values::date($raw['date_created'] ?? null),
            updatedAt: Values::date($raw['date_updated'] ?? null),
            owners: $this->owners((array) ($raw['vendors'] ?? []), (array) ($raw['landlords'] ?? [])),
            raw: $raw,
        );
    }

    /**
     * A contact listed as both vendor and landlord is merged into one owner with both roles.
     *
     * @return list<OwnerRecord>
     */
    private function owners(array $vendors, array $landlords): array
    {
        $owners = [];
        $anonymous = 0;

        foreach (['vendor' => $vendors, 'landlord' => $landlords] as $role => $contacts) {
            foreach ($contacts as $contact) {
                $contact = (array) $contact;
                $id = Values::string($contact['contact_id'] ?? null);
                $key = $id ?? '_anonymous_'.$anonymous++;

                $owners[$key] ??= new OwnerRecord(
                    externalReference: $id,
                    ownerType: Values::string($contact['company_name'] ?? null) && ! Values::string($contact['surname'] ?? null)
                        ? OwnerType::Organisation : OwnerType::Individual,
                    title: Values::string($contact['salutation'] ?? null),
                    firstName: Values::string($contact['forename'] ?? null),
                    lastName: Values::string($contact['surname'] ?? null),
                    organisationName: Values::string($contact['company_name'] ?? null),
                    email: Values::string($contact['email_address'] ?? null),
                    phone: Values::string($contact['tel_home'] ?? null),
                    mobile: Values::string($contact['tel_mobile'] ?? null),
                    isPrimaryContact: Values::bool($contact['is_primary'] ?? false),
                );

                $role === 'vendor' ? $owners[$key]->isVendor = true : $owners[$key]->isLandlord = true;
            }
        }

        return array_values($owners);
    }

    public function fetchPage(CrmConnection $connection, ?string $cursor = null): ApiPage
    {
        $this->requireCredentials($connection, 'agency_id', 'api_key');

        $body = $this->getJson(
            $this->http($connection)->withHeaders([
                'X-PF-Api-Key' => $this->credential($connection, 'api_key'),
                'X-PF-Agency' => $this->credential($connection, 'agency_id'),
            ]),
            '/api/listings',
            array_filter(['limit' => self::PAGE_SIZE, 'cursor' => $cursor]),
        );

        if (! isset($body['data']) || ! is_array($body['data'])) {
            throw new CrmApiException('PropertyFlow returned an unexpected response structure.');
        }

        return new ApiPage(
            records: array_values($body['data']),
            nextCursor: Values::string($body['meta']['next_cursor'] ?? null),
            total: isset($body['meta']['total']) ? (int) $body['meta']['total'] : null,
        );
    }
}
