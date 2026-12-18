<?php

use App\Http\Controllers\Api\V1;
use Illuminate\Support\Facades\Route;

/*
|--------------------------------------------------------------------------
| PropertyLink JSON API, version 1. Documented in docs/API.md.
|--------------------------------------------------------------------------
| Authenticate with a Sanctum bearer token. Every tenant-owned resource is
| scoped to the caller's company; platform administrators choose a company
| with the X-Company-Id header.
*/

Route::prefix('v1')->name('api.v1.')->group(function () {
    Route::post('auth/token', [V1\AuthTokenController::class, 'store'])->middleware('throttle:10,1')->name('auth.token');

    Route::middleware(['auth:sanctum', 'tenant', 'throttle:api'])->group(function () {
        Route::delete('auth/token', [V1\AuthTokenController::class, 'destroy'])->name('auth.logout');
        Route::get('me', [V1\AuthTokenController::class, 'me'])->name('me');

        Route::get('companies', [V1\CompanyController::class, 'index'])->name('companies.index');
        Route::post('companies', [V1\CompanyController::class, 'store'])->name('companies.store');
        Route::get('companies/{company}', [V1\CompanyController::class, 'show'])->name('companies.show');
        Route::patch('companies/{company}', [V1\CompanyController::class, 'update'])->name('companies.update');

        Route::get('crm-providers', [V1\CrmConnectionController::class, 'providers'])->name('crm-providers.index');

        Route::middleware('company.selected')->group(function () {
            Route::get('dashboard', V1\DashboardController::class)->name('dashboard');

            Route::apiResource('properties', V1\PropertyController::class)->except('destroy');
            Route::get('properties/{property}/owners', [V1\PropertyController::class, 'owners'])->name('properties.owners');
            Route::get('properties/{property}/activities', [V1\PropertyActivityController::class, 'forProperty'])->name('properties.activities.index');
            Route::post('properties/{property}/activities', [V1\PropertyActivityController::class, 'store'])->name('properties.activities.store');

            Route::apiResource('addresses', V1\AddressController::class)->except('destroy');

            Route::get('vendors', [V1\OwnerController::class, 'vendors'])->name('vendors.index');
            Route::get('landlords', [V1\OwnerController::class, 'landlords'])->name('landlords.index');
            Route::apiResource('owners', V1\OwnerController::class)->except('destroy');
            Route::get('owners/{owner}/properties', [V1\OwnerController::class, 'properties'])->name('owners.properties');

            Route::apiResource('ownerships', V1\OwnershipController::class);

            Route::get('activities', [V1\PropertyActivityController::class, 'index'])->name('activities.index');

            Route::apiResource('crm-connections', V1\CrmConnectionController::class)->parameters(['crm-connections' => 'connection']);
            Route::post('crm-connections/{connection}/activate', [V1\CrmConnectionController::class, 'activate'])->name('crm-connections.activate');
            Route::post('crm-connections/{connection}/test', [V1\CrmConnectionController::class, 'test'])->name('crm-connections.test');

            Route::get('imports', [V1\DataImportController::class, 'index'])->name('imports.index');
            Route::post('imports', [V1\DataImportController::class, 'store'])->name('imports.store');
            Route::post('imports/api', [V1\DataImportController::class, 'storeFromApi'])->name('imports.api');
            Route::get('imports/{import}', [V1\DataImportController::class, 'show'])->name('imports.show');
            Route::get('imports/{import}/rows', [V1\DataImportController::class, 'rows'])->name('imports.rows');
        });
    });
});
