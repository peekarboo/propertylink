<?php

namespace App\Crm\Synthetic;

use App\Crm\Contracts\CrmSampleFormatter;
use App\Crm\Data\AddressRecord;
use App\Crm\Data\OwnerRecord;
use App\Crm\Data\PropertyRecord;
use App\Enums\OwnerType;
use App\Enums\PropertyStatus;
use App\Enums\PropertyType;
use App\Enums\RentFrequency;
use App\Enums\Tenure;
use Carbon\CarbonImmutable;
use Faker\Factory;
use Faker\Generator;

/**
 * Deterministically generates entirely synthetic property portfolios.
 *
 * Nothing here is real: names come from Faker, phone numbers use the ranges
 * Ofcom reserves for drama (01632 960xxx, 07700 900xxx), email addresses use
 * the reserved example.* domains and UPRNs use a 9xxxxxxxxxxx range.
 * The same seed always produces the same portfolio.
 */
class PortfolioGenerator
{
    /** [town, county, postcode area, typical house price] */
    private const TOWNS = [
        ['Leeds', 'West Yorkshire', 'LS', 260000], ['Bristol', 'Bristol', 'BS', 360000],
        ['Bath', 'Somerset', 'BA', 450000], ['Manchester', 'Greater Manchester', 'M', 250000],
        ['York', 'North Yorkshire', 'YO', 330000], ['Norwich', 'Norfolk', 'NR', 280000],
        ['Exeter', 'Devon', 'EX', 320000], ['Nottingham', 'Nottinghamshire', 'NG', 230000],
        ['Reading', 'Berkshire', 'RG', 400000], ['Brighton', 'East Sussex', 'BN', 440000],
        ['Cambridge', 'Cambridgeshire', 'CB', 500000], ['Oxford', 'Oxfordshire', 'OX', 520000],
        ['Sheffield', 'South Yorkshire', 'S', 220000], ['Leicester', 'Leicestershire', 'LE', 240000],
        ['Chester', 'Cheshire', 'CH', 290000], ['Durham', 'County Durham', 'DH', 180000],
        ['Lincoln', 'Lincolnshire', 'LN', 210000], ['Guildford', 'Surrey', 'GU', 560000],
        ['Canterbury', 'Kent', 'CT', 380000], ['Harrogate', 'North Yorkshire', 'HG', 340000],
    ];

    private const STREET_NAMES = [
        'Mill', 'Church', 'Station', 'Victoria', 'Oak', 'Elm', 'Park', 'Queens', 'Kings', 'Manor', 'Orchard',
        'Meadow', 'Willow', 'Chestnut', 'Albert', 'Highfield', 'Grange', 'Springfield', 'Beech', 'Riverside',
        'Westfield', 'Cedar', 'Hawthorn', 'Rectory', 'Windsor', 'Brook', 'Hillside', 'Ashgrove', 'Lime', 'Belmont',
    ];

    private const STREET_SUFFIXES = ['Road', 'Lane', 'Street', 'Avenue', 'Close', 'Crescent', 'Gardens', 'Way', 'Drive', 'Terrace', 'Grove', 'Place'];

    private const BLOCK_SUFFIXES = ['Court', 'House', 'Lodge', 'Mansions', 'Point', 'Apartments', 'Wharf', 'Heights'];

    private const HOUSE_NAMES = ['Rose Cottage', 'The Old Rectory', 'Ivy House', 'The Willows', 'Orchard End', 'Holly Lodge', 'The Granary', 'Fern Cottage', 'Meadow View', 'Brook House'];

    private const LOCALITIES = ['Westbury', 'Northgate', 'Easton', 'Southfields', 'Highbury Park', 'Kingsmead', 'Abbeyfield', 'Moorside'];

    private const ORGANISATIONS = ['Holdings Ltd', 'Property Investments Ltd', 'Estates LLP', 'Lettings Ltd', 'Residential Ltd', 'Homes Ltd'];

    private const EMAIL_DOMAINS = ['example.com', 'example.org', 'example.net'];

    private Generator $faker;

    private int $ownerSequence;

    private int $uprnSequence;

    /** @var list<array{owner: OwnerRecord, market: string}> */
    private array $ownerPool = [];

    public function __construct(private int $seed = 1)
    {
        $this->faker = Factory::create('en_GB');
        $this->faker->seed($seed);
    }

    /**
     * Generate a portfolio of property listings rendered with a provider's identifiers.
     *
     * @return list<PropertyRecord>
     */
    public function generate(int $count, CrmSampleFormatter $formatter, int $firstPropertySequence = 1, int $firstOwnerSequence = 1): array
    {
        $this->ownerSequence = $firstOwnerSequence;
        $this->uprnSequence = 900000000000 + ($this->seed % 9000) * 100000;
        $this->ownerPool = [];
        $records = [];

        for ($i = 0; $i < $count; $i++) {
            $reference = $formatter->propertyReference($firstPropertySequence + $i);

            // Roughly 8% of listings are a re-listing of an address marketed earlier.
            if ($i > 10 && $this->faker->boolean(8)) {
                $previousIndex = $this->faker->numberBetween(0, $i - 1);
                $records[] = $this->relist($records[$previousIndex], $reference, $formatter);
                $records[$previousIndex] = $this->closeOut($records[$previousIndex]);

                continue;
            }

            $records[] = $this->listing($reference, $this->address(), $formatter);
        }

        return $records;
    }

    /**
     * Generate the same physical addresses for several providers, each using its own
     * identifiers, owner references and, via its formatter, its own address format.
     *
     * @param  array<string, CrmSampleFormatter>  $formatters
     * @return array<string, list<PropertyRecord>>
     */
    public function overlapping(int $count, array $formatters): array
    {
        $this->uprnSequence = 900000000000 + ($this->seed % 9000) * 100000;
        $addresses = [];
        $people = [];

        for ($i = 0; $i < $count; $i++) {
            $addresses[] = $this->address();
            $people[] = $this->faker->boolean(85) ? $this->person() : $this->organisation();
        }

        $result = [];
        $providerIndex = 0;

        foreach ($formatters as $key => $formatter) {
            $records = [];
            $this->ownerSequence = 500 + $providerIndex * 1000;

            foreach ($addresses as $i => $address) {
                $copy = clone $address;

                // Not every CRM holds the UPRN, and some leave the county out.
                if ($this->faker->boolean(35)) {
                    $copy->uprn = null;
                }

                if ($this->faker->boolean(25)) {
                    $copy->county = null;
                }

                $record = $this->listing($formatter->propertyReference(5000 + $i + $providerIndex * 7), $copy, $formatter, withOwners: false);
                $owner = clone $people[$i];
                $owner->externalReference = $formatter->ownerReference($this->ownerSequence++);
                $owner->isVendor = $record->status->isSales() || ($record->askingPrice !== null);
                $owner->isLandlord = ! $owner->isVendor;
                $owner->isPrimaryContact = true;
                $record->owners = [$owner];
                $records[] = $record;
            }

            $result[$key] = $records;
            $providerIndex++;
        }

        return $result;
    }

    private function listing(string $reference, AddressRecord $address, CrmSampleFormatter $formatter, bool $withOwners = true, ?CarbonImmutable $notBefore = null): PropertyRecord
    {
        $type = $this->propertyType($address);
        $market = $this->faker->boolean(60) ? 'sales' : 'lettings';
        $status = $this->status($market);
        $bedrooms = $this->bedrooms($type);
        $townPrice = $this->townPrice($address->town);
        $price = $this->price($type, $bedrooms, $townPrice);

        $created = CarbonImmutable::instance($this->faker->dateTimeBetween($notBefore?->toDateTimeString() ?? '2021-01-01', '2026-11-15'))->setSecond(0);
        $listed = $status === PropertyStatus::Valuation ? null : $created->addDays($this->faker->numberBetween(0, 21))->startOfDay();
        $updated = CarbonImmutable::instance($this->faker->dateTimeBetween($created->toDateTimeString(), '2026-12-01'))->setSecond(0);

        $isLetting = $market === 'lettings';
        $weekly = $isLetting && $this->faker->boolean(10);
        $rent = (int) (round($price * 0.0045 / 25) * 25);

        $record = new PropertyRecord(
            externalReference: $reference,
            address: $address,
            status: $status,
            externalStatus: null,
            propertyType: $type,
            bedrooms: $bedrooms,
            bathrooms: $this->faker->boolean(90) ? max(1, min(4, intdiv($bedrooms, 2) + $this->faker->numberBetween(0, 1))) : null,
            tenure: $this->tenure($type, $isLetting),
            askingPrice: $isLetting ? null : $price,
            rentalPrice: $isLetting ? ($weekly ? (int) round($rent * 12 / 52) : $rent) : null,
            rentFrequency: $isLetting ? ($weekly ? RentFrequency::Weekly : RentFrequency::Monthly) : null,
            summary: $this->summary($type, $bedrooms, $address),
            listedAt: $listed,
            createdAt: $created,
            updatedAt: $updated,
        );

        if ($withOwners) {
            $record->owners = $this->owners($market, $status, $formatter);
        }

        return $record;
    }

    /** A new listing for the same physical address, created after the earlier one. */
    private function relist(PropertyRecord $previous, string $reference, CrmSampleFormatter $formatter): PropertyRecord
    {
        $notBefore = ($previous->createdAt ?? CarbonImmutable::parse('2021-01-01'))->addMonths(3);

        if ($notBefore->greaterThan(CarbonImmutable::parse('2026-10-01'))) {
            $notBefore = CarbonImmutable::parse('2026-10-01');
        }

        $record = $this->listing($reference, clone $previous->address, $formatter, notBefore: $notBefore);
        $record->propertyType = $previous->propertyType;
        $record->bedrooms = $previous->bedrooms;
        $record->tenure = $previous->tenure ?? $record->tenure;

        return $record;
    }

    /** An earlier listing of a re-listed address has finished: sold, let or withdrawn. */
    private function closeOut(PropertyRecord $record): PropertyRecord
    {
        $record->status = $record->status->isLettings() || $record->rentalPrice !== null
            ? $this->faker->randomElement([PropertyStatus::Let, PropertyStatus::Withdrawn])
            : $this->faker->randomElement([PropertyStatus::Sold, PropertyStatus::Withdrawn]);
        $record->listedAt ??= $record->createdAt?->addDays(7)->startOfDay();

        return $record;
    }

    private function address(): AddressRecord
    {
        [$town, $county, $area] = $this->faker->randomElement(self::TOWNS);
        $street = $this->faker->randomElement(self::STREET_NAMES).' '.$this->faker->randomElement(self::STREET_SUFFIXES);
        $isFlat = $this->faker->boolean(35);
        $hasHouseName = ! $isFlat && $this->faker->boolean(8);

        return new AddressRecord(
            flatNumber: $isFlat ? (string) $this->faker->numberBetween(1, 40) : null,
            buildingName: $isFlat
                ? $this->faker->randomElement(self::STREET_NAMES).' '.$this->faker->randomElement(self::BLOCK_SUFFIXES)
                : ($hasHouseName ? $this->faker->randomElement(self::HOUSE_NAMES) : null),
            buildingNumber: $hasHouseName || ($isFlat && $this->faker->boolean(40)) ? null : (string) $this->faker->numberBetween(1, 220),
            street: $street,
            locality: $this->faker->boolean(12) ? $this->faker->randomElement(self::LOCALITIES) : null,
            town: $town,
            county: $this->faker->boolean(85) ? $county : null,
            postcode: sprintf('%s%d %d%s', $area, $this->faker->numberBetween(1, 28), $this->faker->numberBetween(1, 9), strtoupper($this->faker->randomLetter().$this->faker->randomLetter())),
            uprn: $this->faker->boolean(85) ? (string) $this->uprnSequence++ : null,
        );
    }

    private function propertyType(AddressRecord $address): PropertyType
    {
        if ($address->flatNumber !== null) {
            return $this->faker->randomElement([PropertyType::Flat, PropertyType::Flat, PropertyType::Flat, PropertyType::Flat, PropertyType::Maisonette, PropertyType::Studio]);
        }

        return $this->faker->randomElement([
            PropertyType::Terraced, PropertyType::Terraced, PropertyType::Terraced,
            PropertyType::SemiDetached, PropertyType::SemiDetached, PropertyType::SemiDetached,
            PropertyType::Detached, PropertyType::Detached, PropertyType::EndOfTerrace,
            PropertyType::Bungalow, PropertyType::Cottage,
        ]);
    }

    private function status(string $market): PropertyStatus
    {
        $weights = $market === 'sales'
            ? ['valuation' => 5, 'for_sale' => 35, 'under_offer' => 10, 'sold_stc' => 15, 'sold' => 25, 'withdrawn' => 10]
            : ['to_let' => 35, 'let_agreed' => 15, 'let' => 40, 'withdrawn' => 10];

        $roll = $this->faker->numberBetween(1, 100);

        foreach ($weights as $status => $weight) {
            if (($roll -= $weight) <= 0) {
                return PropertyStatus::from($status);
            }
        }

        return PropertyStatus::Withdrawn;
    }

    private function bedrooms(PropertyType $type): int
    {
        return match ($type) {
            PropertyType::Studio => 0,
            PropertyType::Flat, PropertyType::Maisonette => $this->faker->numberBetween(1, 3),
            PropertyType::Detached => $this->faker->numberBetween(3, 6),
            PropertyType::Bungalow, PropertyType::Cottage => $this->faker->numberBetween(2, 4),
            default => $this->faker->numberBetween(2, 5),
        };
    }

    private function townPrice(?string $town): int
    {
        foreach (self::TOWNS as [$name, , , $price]) {
            if ($name === $town) {
                return $price;
            }
        }

        return 280000;
    }

    private function price(PropertyType $type, int $bedrooms, int $townPrice): int
    {
        $factor = match ($type) {
            PropertyType::Studio => 0.45,
            PropertyType::Flat, PropertyType::Maisonette => 0.55,
            PropertyType::Terraced => 0.8,
            PropertyType::EndOfTerrace => 0.85,
            PropertyType::SemiDetached, PropertyType::Bungalow => 1.0,
            PropertyType::Cottage => 1.1,
            PropertyType::Detached => 1.5,
            PropertyType::Other => 1.0,
        };

        $price = $townPrice * $factor * (0.75 + max($bedrooms, 1) * 0.12) * $this->faker->randomFloat(2, 0.85, 1.2);

        return (int) (round($price / 5000) * 5000);
    }

    private function tenure(PropertyType $type, bool $isLetting): ?Tenure
    {
        if ($isLetting && $this->faker->boolean(40)) {
            return null; // Lettings records often omit tenure.
        }

        return $type->isFlat()
            ? ($this->faker->boolean(80) ? Tenure::Leasehold : $this->faker->randomElement([Tenure::ShareOfFreehold, Tenure::Commonhold]))
            : ($this->faker->boolean(95) ? Tenure::Freehold : Tenure::Leasehold);
    }

    private function summary(PropertyType $type, int $bedrooms, AddressRecord $address): ?string
    {
        if ($this->faker->boolean(15)) {
            return null;
        }

        $size = $bedrooms === 0 ? 'A' : sprintf('A %d bedroom', $bedrooms);
        $feature = $this->faker->randomElement([
            'close to local amenities', 'with a private rear garden', 'offered with no onward chain',
            'within walking distance of the station', 'recently refurbished throughout', 'with off-street parking',
        ]);

        return sprintf('%s %s in %s, %s.', $size, strtolower($type->label()), $address->town, $feature);
    }

    /** @return list<OwnerRecord> */
    private function owners(string $market, PropertyStatus $status, CrmSampleFormatter $formatter): array
    {
        $roll = $this->faker->numberBetween(1, 100);

        if ($roll <= 3) {
            return []; // Some CRM records arrive without owners.
        }

        $isLetting = $market === 'lettings';
        $owners = [];

        // Portfolio landlords: lettings often reuse an existing landlord; a few sales are
        // landlords selling one of their properties, making them both vendor and landlord.
        $reuseChance = $isLetting ? 40 : 12;
        $candidates = array_values(array_filter($this->ownerPool, fn ($entry) => $entry['market'] === 'lettings'));

        if ($candidates && $this->faker->boolean($reuseChance)) {
            $owners[] = clone $this->faker->randomElement($candidates)['owner'];
        } elseif ($roll <= 8 || ($isLetting && $roll <= 15)) {
            $owners[] = $this->withReference($this->organisation(), $formatter);
        } else {
            $owners[] = $this->withReference($this->person(), $formatter);

            if ($this->faker->boolean(25)) {
                $partner = $this->person(lastName: $owners[0]->lastName);
                $owners[] = $this->withReference($partner, $formatter);
            }
        }

        // Occasionally a tenanted property is sold with the tenant in situ: same owner, both roles.
        $tenantInSitu = ! $isLetting && $this->faker->boolean(6);

        foreach ($owners as $index => $owner) {
            $owner->isVendor = ! $isLetting;
            $owner->isLandlord = $isLetting || $tenantInSitu;
            $owner->isPrimaryContact = $index === 0;

            if (! collect($this->ownerPool)->contains(fn ($entry) => $entry['owner']->externalReference === $owner->externalReference)) {
                $this->ownerPool[] = ['owner' => clone $owner, 'market' => $market];
            }
        }

        return $owners;
    }

    private function withReference(OwnerRecord $owner, CrmSampleFormatter $formatter): OwnerRecord
    {
        $owner->externalReference = $formatter->ownerReference($this->ownerSequence++);

        return $owner;
    }

    private function person(?string $lastName = null): OwnerRecord
    {
        $female = $this->faker->boolean();
        $first = $female ? $this->faker->firstNameFemale() : $this->faker->firstNameMale();
        $last = $lastName ?? $this->faker->lastName();
        $slug = strtolower(preg_replace('/[^a-z]/i', '', $first).'.'.preg_replace('/[^a-z]/i', '', $last));

        return new OwnerRecord(
            externalReference: null,
            ownerType: OwnerType::Individual,
            title: $this->faker->boolean(85) ? ($female ? $this->faker->randomElement(['Mrs', 'Ms', 'Miss', 'Dr']) : $this->faker->randomElement(['Mr', 'Mr', 'Mr', 'Dr'])) : null,
            firstName: $first,
            lastName: $last,
            email: $this->faker->boolean(85) ? $slug.$this->faker->numberBetween(1, 999).'@'.$this->faker->randomElement(self::EMAIL_DOMAINS) : null,
            phone: $this->faker->boolean(50) ? sprintf('01632 960%03d', $this->faker->numberBetween(0, 999)) : null,
            mobile: $this->faker->boolean(80) ? sprintf('07700 900%03d', $this->faker->numberBetween(0, 999)) : null,
        );
    }

    private function organisation(): OwnerRecord
    {
        $name = $this->faker->lastName().' '.$this->faker->randomElement(self::ORGANISATIONS);
        $slug = strtolower(preg_replace('/[^a-z]/i', '', explode(' ', $name)[0]));

        return new OwnerRecord(
            externalReference: null,
            ownerType: OwnerType::Organisation,
            organisationName: $name,
            email: 'lettings@'.$slug.'-'.$this->faker->numberBetween(1, 99).'.'.$this->faker->randomElement(self::EMAIL_DOMAINS),
            phone: sprintf('01632 960%03d', $this->faker->numberBetween(0, 999)),
        );
    }
}
