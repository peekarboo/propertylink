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
use Illuminate\Support\Str;

/**
 * Seeds an entirely synthetic demo environment for local development.
 *
 * No credentials are stored in the repository: the demo account password comes
 * from SEED_DEMO_PASSWORD or is generated, and the sandbox CRM credentials are
 * generated on every run. Both are printed and written to
 * storage/app/private/demo-credentials.txt.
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
            'users' => [
                ['name' => 'Kai Manager', 'email' => 'manager@kingsgate.test', 'role' => UserRole::Admin],
            ],
            'seed' => 303,
        ],
    ];

    public const CREDENTIALS_FILE = 'demo-credentials.txt';

    private string $password;

    /** @var list<string> */
    private array $summary = [];

    public function run(): void
    {
        $perCompany = max(10, (int) env('SEED_PROPERTIES_PER_COMPANY', 1500));
        $registry = app(CrmRegistry::class);
        $this->password = (string) env('SEED_DEMO_PASSWORD') ?: Str::password(16, symbols: false);

        $admin = User::create([
            'name' => 'Platform Admin',
            'email' => 'admin@propertylink.test',
            'password' => Hash::make($this->password),
            'role' => UserRole::Admin,
        ]);
        $admin->forceFill(['is_platform_admin' => true, 'email_verified_at' => now()])->save();

        foreach (self::COMPANIES as $definition) {
            $company = Company::create(collect($definition)->only(['name', 'slug', 'contact_name', 'email', 'phone', 'town', 'postcode'])->all());

            foreach ($definition['users'] as $user) {
                User::create([...$user, 'company_id' => $company->id, 'password' => Hash::make($this->password)])
                    ->forceFill(['email_verified_at' => now()])->save();
            }

            $connection = CrmConnection::create([
                'company_id' => $company->id,
                'provider' => $definition['provider'],
                'name' => $definition['provider']->label().' (sandbox)',
                'credentials' => $this->sandboxCredentials($definition['provider'], $definition['slug']),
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
            'credentials' => $this->sandboxCredentials(CrmProvider::RealtyBase, 'northfield-legacy'),
        ]);

        // A company with no data or connection yet, to show empty states.
        $empty = Company::create(['name' => 'Ashdown Homes', 'slug' => 'ashdown-homes', 'town' => 'Canterbury', 'email' => 'hello@ashdown.example.com']);
        User::create(['name' => 'Ash Manager', 'email' => 'manager@ashdown.test', 'company_id' => $empty->id, 'role' => UserRole::Admin, 'password' => Hash::make($this->password)])
            ->forceFill(['email_verified_at' => now()])->save();

        $this->writeCredentials();
    }

    /**
     * Fresh credentials in the format each simulated CRM accepts. They only
     * work against the built-in simulators.
     *
     * @return array<string, string>
     */
    private function sandboxCredentials(CrmProvider $provider, string $account): array
    {
        $credentials = match ($provider) {
            CrmProvider::EstateConnect => ['api_key' => 'ec_sandbox_'.Str::random(24)],
            CrmProvider::PropertyFlow => ['agency_id' => (string) random_int(1000, 9999), 'api_key' => 'pf_test_'.Str::random(24)],
            CrmProvider::RealtyBase => ['username' => str_replace('-', '.', $account).'.integration', 'password' => 'rb-sandbox-'.Str::random(24)],
        };

        $this->summary[] = sprintf('%s (%s): %s', $account, $provider->label(), collect($credentials)->map(fn ($value, $key) => "{$key}={$value}")->implode(', '));

        return $credentials;
    }

    private function writeCredentials(): void
    {
        $lines = [
            'PropertyLink demo credentials (generated by the seeder; local use only)',
            '',
            'Password for every demo account: '.$this->password,
            '',
            'Sandbox CRM credentials:',
            ...array_map(fn ($line) => '  '.$line, $this->summary),
        ];

        Storage::disk('local')->put(self::CREDENTIALS_FILE, implode(PHP_EOL, $lines).PHP_EOL);

        $this->command?->newLine();
        $this->command?->info('Demo account password: '.$this->password);
        $this->command?->info('Demo credentials saved to storage/app/private/'.self::CREDENTIALS_FILE);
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
