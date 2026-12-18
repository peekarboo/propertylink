<?php

namespace App\Http\Middleware;

use App\Models\Company;
use App\Support\Tenancy\TenantContext;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * Resolves the company the authenticated user is acting for and enforces tenant isolation.
 *
 * Company users always act for their own company. Platform administrators choose a
 * company: in the browser it is held in the session (company switcher); over the API
 * it is passed in the X-Company-Id header.
 */
class ResolveTenant
{
    public const SESSION_KEY = 'acting_company_id';

    public const HEADER = 'X-Company-Id';

    public function __construct(private TenantContext $context) {}

    public function handle(Request $request, Closure $next): Response
    {
        $user = $request->user();

        // Everything after this point is tenant-scoped; with no company, scoped queries match nothing.
        $this->context->enforce();

        if (! $user) {
            return $next($request);
        }

        $company = $user->isPlatformAdmin()
            ? $this->companyForAdmin($request, $user->company_id)
            : $user->company;

        if (! $user->isPlatformAdmin() && ! $company) {
            abort(403, 'Your account is not associated with a company.');
        }

        if ($company && ! $company->is_active && ! $user->isPlatformAdmin()) {
            abort(403, 'Your company account is inactive.');
        }

        $this->context->set($company);

        return $next($request);
    }

    public function terminate(Request $request, Response $response): void
    {
        $this->context->clear();
    }

    private function companyForAdmin(Request $request, ?int $ownCompanyId): ?Company
    {
        if (($request->is('api/*') || $request->expectsJson()) && $request->hasHeader(self::HEADER)) {
            $value = (string) $request->header(self::HEADER);

            return Company::query()->where('public_id', $value)->first()
                ?? abort(404, 'The company in the X-Company-Id header was not found.');
        }

        if ($request->hasSession() && ($id = $request->session()->get(self::SESSION_KEY))) {
            if ($company = Company::query()->find($id)) {
                return $company;
            }
        }

        return ($ownCompanyId ? Company::query()->find($ownCompanyId) : null)
            ?? Company::query()->where('is_active', true)->orderBy('name')->first();
    }
}
