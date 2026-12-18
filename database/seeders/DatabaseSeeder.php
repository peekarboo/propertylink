<?php

namespace Database\Seeders;

use App\Crm\CrmRegistry;
use App\Crm\Synthetic\PortfolioGenerator;
use App\Enums\CrmProvider;
use App\Enums\ImportSourceType;
use App\Enums\ImportStatus;
use App\Enums\UserRole;
use App\Models\Company;
use App\Models\CrmConnection;
use App\Models\DataImport;
use App\Models\User;
use App\Services\Imports\ImportProcessor;
use App\Support\SampleData;
use Database\Seeders\Support\PortfolioWriter;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Storage;

/**
 * Seeds an entirely synthetic demo environment. The password for every demo
 * account is "password"; these accounts are for local development only.
 */
class DatabaseSeeder extends Seeder
{
    private const COMPANIES = [
        [
            'name' => 'Northfield Estates',
            'slug' => 'northfield-estates',
            'contact_name' => 'Operations Team',
            'email' => 'hello@northfield.example.com',
            'phone' => '01632 960101',
            'town' => 'Leeds',
            'postcode' => 'LS1 4AB',
            'provider' => CrmProvider::EstateConnect,
            'credentials' => ['api_key' => '***REMOVED***'],
            'users' => [
                ['name' => 'Nadia Manager', 'email' => 'manager@northfield.test', 'role' => UserRole::Admin],
                ['name' => 'Noah Negotiator', 'email' => 'agent@northfield.test', 'role' => UserRole::Member],
            ],
            'seed' => 101,
        ],
        [
            'name' => 'Harbour & Vale Lettings',
            'slug' => 'harbour-vale-lettings',
            'contact_name' => 'Lettings Desk',
            'email' => 'lettings@harbourvale.example.org',
            'phone' => '01632 960202',
            'town' => 'Bristol',
            'postcode' => 'BS1 5TR',
            'provider' => CrmProvider::PropertyFlow,
            'credentials' => ['agency_id' => '4417', 'api_key' => '***REMOVED***'],
            'users' => [
                ['name' => 'Hannah Manager', 'email' => 'manager@harbourvale.test', 'role' => UserRole::Admin],
            ],
            'seed' => 202,
        ],
        [
            'name' => 'Kingsgate Property Group',
            'slug' => 'kingsgate-property-group',
            'contact_name' => 'Head Office',
            'email' => 'info@kingsgate.example.net',
            'phone' => '01632 960303',
            'town' => 'York',
            'postcode' => 'YO1 7HH',
            'provider' => CrmProvider::RealtyBase,
            'credentials' => ['username' => 'kingsgate.integration', 'password' => '***REMOVED***'],
            'users' => [
                ['name' => 'Kai Manager', 'email' => 'manager@kingsgate.test', 'role' => UserRole::Admin],
            ],
            'seed' => 303,
        ],
    ];

    public function run(): void
    {
        $perCompany = max(10, (int) env('SEED_PROPERTIES_PER_COMPANY', 1500));
        $registry = app(CrmRegistry::class);

        $admin = User::create([
            'name' => 'Platform Admin',
            'email' => 'admin@propertylink.test',
            'password' => Hash::make('password'),
            'role' => UserRole::Admin,
        ]);
        $admin->forceFill(['is_platform_admin' => true, 'email_verified_at' => now()])->save();

        foreach (self::COMPANIES as $definition) {
            $company = Company::create(collect($definition)->only(['name', 'slug', 'contact_name', 'email', 'phone', 'town', 'postcode'])->all());

            foreach ($definition['users'] as $user) {
                User::create([...$user, 'company_id' => $company->id, 'password' => Hash::make('password')])
                    ->forceFill(['email_verified_at' => now()])->save();
            }

            $connection = CrmConnection::create([
                'company_id' => $company->id,
                'provider' => $definition['provider'],
                'name' => $definition['provider']->label().' (sandbox)',
                'credentials' => $definition['credentials'],
            ]);
            $connection->activate();

            $formatter = $registry->formatter($definition['provider']);
            $records = (new PortfolioGenerator($definition['seed']))->generate($perCompany, $formatter);
            $stats = (new PortfolioWriter($company, $connection, $formatter, $definition['seed']))->write($records);

            $this->command?->info(sprintf(
                '%s: %d properties, %d addresses, %d owners, %d ownerships, %d activities',
                $company->name, $stats['properties'], $stats['addresses'], $stats['owners'], $stats['ownerships'], $stats['activities'],
            ));

            $this->runSampleImport($company, $connection, $admin);
        }

        // A previous, now inactive connection: a company keeps only one active connection.
        CrmConnection::create([
            'company_id' => Company::query()->where('slug', 'northfield-estates')->value('id'),
            'provider' => CrmProvider::RealtyBase,
            'name' => 'RealtyBase (previous CRM)',
            'credentials' => ['username' => 'northfield.legacy', 'password' => '***REMOVED***'],
        ]);

        // A company with no data or connection yet, to show empty states.
        $empty = Company::create(['name' => 'Ashdown Homes', 'slug' => 'ashdown-homes', 'town' => 'Canterbury', 'email' => 'hello@ashdown.example.com']);
        User::create(['name' => 'Ash Manager', 'email' => 'manager@ashdown.test', 'company_id' => $empty->id, 'role' => UserRole::Admin, 'password' => Hash::make('password')])
            ->forceFill(['email_verified_at' => now()])->save();
    }

    /** Import the provider's sample CSV so the imports screens have real results to show. */
    private function runSampleImport(Company $company, CrmConnection $connection, User $user): void
    {
        $file = collect(SampleData::catalogue())->first(fn ($entry) => $entry['provider'] === $connection->provider->value && $entry['format'] === 'csv');

        if (! $file) {
            return;
        }

        $path = 'imports/'.$company->public_id.'/seed-'.basename($file['file']);
        Storage::disk('local')->put($path, file_get_contents(SampleData::path($file['file'])));

        $import = DataImport::create([
            'company_id' => $company->id,
            'crm_connection_id' => $connection->id,
            'user_id' => $user->id,
            'provider' => $connection->provider,
            'source_type' => ImportSourceType::Csv,
            'original_filename' => basename($file['file']),
            'stored_path' => $path,
            'status' => ImportStatus::Pending,
        ]);

        $import = app(ImportProcessor::class)->process($import);

        $this->command?->info(sprintf('  sample import %s: %d created, %d updated, %d rejected', basename($file['file']), $import->created_count, $import->updated_count, $import->rejected_count));
    }
}
