<?php

namespace App\Providers;

use App\Crm\CrmRegistry;
use App\Models\Company;
use App\Models\Ownership;
use App\Models\Property;
use App\Models\User;
use App\Observers\OwnershipObserver;
use App\Observers\PropertyObserver;
use App\Services\Activity\ActivitySource;
use App\Support\Tenancy\TenantContext;
use Illuminate\Cache\RateLimiting\Limit;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\ServiceProvider;

class AppServiceProvider extends ServiceProvider
{
    public function register(): void
    {
        // Scoped bindings are reset between queued jobs, so tenant state never bleeds across work.
        $this->app->scoped(TenantContext::class);
        $this->app->scoped(ActivitySource::class);
        $this->app->singleton(CrmRegistry::class);
    }

    public function boot(): void
    {
        Property::observe(PropertyObserver::class);
        Ownership::observe(OwnershipObserver::class);


        Gate::define('manage-companies', fn (User $user) => $user->isPlatformAdmin());
        Gate::define('view-company', fn (User $user, Company $company) => $user->isPlatformAdmin() || $user->company_id === $company->id);
        Gate::define('update-company', fn (User $user, Company $company) => $user->isPlatformAdmin()
            || ($user->company_id === $company->id && $user->isCompanyAdmin()));
        Gate::define('manage-connections', fn (User $user) => $user->canManageConnections());

        RateLimiter::for('api', fn (Request $request) => Limit::perMinute(120)->by($request->user()?->id ?: $request->ip()));
    }
}
