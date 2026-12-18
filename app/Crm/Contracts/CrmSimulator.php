<?php

namespace App\Crm\Contracts;

use Illuminate\Http\Request;

/**
 * The provider-specific behaviour of a simulated CRM API: how it authenticates
 * callers and how it pages its responses.
 */
interface CrmSimulator
{
    /** Return a stable account key for valid credentials, or null if they are rejected. */
    public function authenticate(Request $request): ?string;

    /**
     * @param  list<array<string, mixed>>  $records  native-format records for the account
     * @return array<string, mixed> the JSON response body
     */
    public function page(Request $request, array $records): array;
}
