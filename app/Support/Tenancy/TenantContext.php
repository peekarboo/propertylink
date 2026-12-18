<?php

namespace App\Support\Tenancy;

use App\Models\Company;

/**
 * Holds the company that the current request (or job) is acting on behalf of.
 *
 * When the context is enforced, every tenant-owned model is automatically
 * constrained to the current company. An enforced context with no company
 * matches no rows at all, so a missing tenant can never leak data.
 */
class TenantContext
{
    private ?Company $company = null;

    private bool $enforced = false;

    public function set(?Company $company): void
    {
        $this->company = $company;
    }

    public function enforce(bool $enforced = true): void
    {
        $this->enforced = $enforced;
    }

    public function company(): ?Company
    {
        return $this->company;
    }

    public function companyId(): ?int
    {
        return $this->company?->getKey();
    }

    public function isEnforced(): bool
    {
        return $this->enforced;
    }

    public function hasCompany(): bool
    {
        return $this->company !== null;
    }

    /**
     * Run a callback as the given company, restoring the previous context afterwards.
     *
     * @template T
     *
     * @param  callable(): T  $callback
     * @return T
     */
    public function runAs(Company $company, callable $callback): mixed
    {
        $previousCompany = $this->company;
        $previousEnforced = $this->enforced;

        $this->company = $company;
        $this->enforced = true;

        try {
            return $callback();
        } finally {
            $this->company = $previousCompany;
            $this->enforced = $previousEnforced;
        }
    }

    public function clear(): void
    {
        $this->company = null;
        $this->enforced = false;
    }
}
