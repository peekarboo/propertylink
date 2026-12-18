<?php

namespace App\Http\Middleware;

use App\Support\Tenancy\TenantContext;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class EnsureCompanySelected
{
    public function __construct(private TenantContext $context) {}

    public function handle(Request $request, Closure $next): Response
    {
        if ($this->context->hasCompany()) {
            return $next($request);
        }

        if ($request->is('api/*') || $request->expectsJson()) {
            abort(422, 'Select a company by sending the X-Company-Id header.');
        }

        return redirect()->route('companies.index')->with('error', 'Create or select a company first.');
    }
}
