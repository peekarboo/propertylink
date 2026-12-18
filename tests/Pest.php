<?php

use App\Enums\UserRole;
use App\Models\Company;
use App\Models\User;
use Illuminate\Contracts\Http\Kernel as HttpKernel;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Client\Request as ClientRequest;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

/*
|--------------------------------------------------------------------------
| Test Case
|--------------------------------------------------------------------------
|
| The closure you provide to your test functions is always bound to a specific PHPUnit test
| case class. By default, that class is "PHPUnit\Framework\TestCase". Of course, you may
| need to change it using the "pest()" function to bind a different classes or traits.
|
*/

pest()->extend(TestCase::class)
    ->use(RefreshDatabase::class)
    ->in('Feature');

/*
|--------------------------------------------------------------------------
| Expectations
|--------------------------------------------------------------------------
|
| When you're writing tests, you often need to check that values meet certain conditions. The
| "expect()" function gives you access to a set of "expectations" methods that you can use
| to assert different things. Of course, you may extend the Expectation API at any time.
|
*/

/*
|--------------------------------------------------------------------------
| Helpers
|--------------------------------------------------------------------------
*/

/** A member (or admin) of the given company, or of a new one. */
function companyUser(?Company $company = null, UserRole $role = UserRole::Member): User
{
    return User::factory()->create([
        'company_id' => ($company ?? Company::factory()->create())->id,
        'role' => $role,
    ]);
}

function companyAdmin(?Company $company = null): User
{
    return companyUser($company, UserRole::Admin);
}

function platformAdmin(): User
{
    return User::factory()->platformAdmin()->create();
}

/** Path of a bundled synthetic sample file. */
function sampleFile(string $file): string
{
    return base_path('database/sample-data/'.$file);
}

/**
 * Route outgoing CRM HTTP calls to the built-in simulator in-process, so API
 * imports and connection tests exercise the real adapters end to end.
 */
function routeCrmCallsToSimulator(): void
{
    Http::fake(function (ClientRequest $request) {
        $server = [];

        foreach ($request->headers() as $name => $values) {
            $server['HTTP_'.strtoupper(str_replace('-', '_', $name))] = implode(', ', $values);
        }

        $response = app(HttpKernel::class)->handle(Request::create($request->url(), $request->method(), [], [], [], $server));

        return Http::response($response->getContent(), $response->getStatusCode(), $response->headers->all());
    });
}
