<?php

namespace App\Http\Requests\Concerns;

use App\Support\Tenancy\TenantContext;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Rules\Exists;
use Illuminate\Validation\Rules\Unique;

trait ScopesToCompany
{
    protected function companyId(): ?int
    {
        return app(TenantContext::class)->companyId();
    }

    /** "exists" restricted to the current company, matching on the public identifier. */
    protected function existsInCompany(string $table): Exists
    {
        return Rule::exists($table, 'public_id')->where('company_id', $this->companyId());
    }

    protected function uniqueInCompany(string $table, string $column): Unique
    {
        return Rule::unique($table, $column)->where('company_id', $this->companyId());
    }
}
