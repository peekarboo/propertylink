<?php

namespace App\Http\Middleware;

use App\Models\Company;
use App\Support\Tenancy\TenantContext;
use Illuminate\Http\Request;
use Inertia\Middleware;

class HandleInertiaRequests extends Middleware
{
    protected $rootView = 'app';

    public function version(Request $request): ?string
    {
        return parent::version($request);
    }

    /**
     * @return array<string, mixed>
     */
    public function share(Request $request): array
    {
        $user = $request->user();
        $context = app(TenantContext::class);
        $company = $context->company();

        return [
            ...parent::share($request),
            'name' => config('app.name'),
            'auth' => [
                'user' => $user ? [
                    'id' => $user->id,
                    'name' => $user->name,
                    'email' => $user->email,
                    'email_verified_at' => $user->email_verified_at,
                    'role' => $user->role?->value,
                    'is_platform_admin' => $user->isPlatformAdmin(),
                    'can_manage_connections' => $user->canManageConnections(),
                    'created_at' => $user->created_at,
                    'updated_at' => $user->updated_at,
                ] : null,
            ],
            'currentCompany' => $company ? fn () => [
                'id' => $company->public_id,
                'name' => $company->name,
                'active_connection' => ($connection = $company->activeCrmConnection) ? [
                    'id' => $connection->public_id,
                    'name' => $connection->name,
                    'provider' => $connection->provider->value,
                    'provider_label' => $connection->provider->label(),
                ] : null,
            ] : null,
            'switchableCompanies' => fn () => $user?->isPlatformAdmin()
                ? Company::query()->orderBy('name')->get(['public_id', 'name'])->map(fn ($c) => ['id' => $c->public_id, 'name' => $c->name])
                : [],
            'flash' => [
                'success' => fn () => $request->session()->get('success'),
                'error' => fn () => $request->session()->get('error'),
            ],
        ];
    }
}
