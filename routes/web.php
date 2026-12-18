<?php

use App\Http\Controllers\AddressController;
use App\Http\Controllers\CompanyController;
use App\Http\Controllers\CompanyUserController;
use App\Http\Controllers\CrmConnectionController;
use App\Http\Controllers\DashboardController;
use App\Http\Controllers\DataImportController;
use App\Http\Controllers\OwnerController;
use App\Http\Controllers\OwnershipController;
use App\Http\Controllers\PropertyActivityController;
use App\Http\Controllers\PropertyController;
use App\Http\Controllers\SampleDataController;
use Illuminate\Support\Facades\Route;
use Inertia\Inertia;

Route::get('/', function () {
    return auth()->check() ? redirect()->route('dashboard') : Inertia::render('Welcome');
})->name('home');

Route::middleware(['auth', 'verified'])->group(function () {
    // Company administration (not tenant-scoped: access is controlled by gates).
    Route::get('companies', [CompanyController::class, 'index'])->name('companies.index');
    Route::get('companies/create', [CompanyController::class, 'create'])->name('companies.create');
    Route::post('companies', [CompanyController::class, 'store'])->name('companies.store');
    Route::get('companies/{company}', [CompanyController::class, 'show'])->name('companies.show');
    Route::get('companies/{company}/edit', [CompanyController::class, 'edit'])->name('companies.edit');
    Route::patch('companies/{company}', [CompanyController::class, 'update'])->name('companies.update');
    Route::post('companies/{company}/users', [CompanyUserController::class, 'store'])->name('companies.users.store');
    Route::delete('companies/{company}/users/{user}', [CompanyUserController::class, 'destroy'])->name('companies.users.destroy');
    Route::post('companies/{company}/switch', [CompanyController::class, 'switch'])->name('companies.switch');

    // Everything below is scoped to the company the user is acting for.
    Route::middleware('company.selected')->group(function () {
        Route::get('dashboard', DashboardController::class)->name('dashboard');

        Route::get('properties/owner-options', [PropertyController::class, 'ownerOptions'])->name('properties.owner-options');
        Route::resource('properties', PropertyController::class)->except('destroy');
        Route::post('properties/{property}/activities', [PropertyActivityController::class, 'store'])->name('properties.activities.store');

        Route::get('addresses/options', [AddressController::class, 'options'])->name('addresses.options');
        Route::resource('addresses', AddressController::class)->except('destroy');

        Route::get('vendors', [OwnerController::class, 'vendors'])->name('vendors.index');
        Route::get('landlords', [OwnerController::class, 'landlords'])->name('landlords.index');
        Route::resource('owners', OwnerController::class)->except('destroy');

        Route::post('ownerships', [OwnershipController::class, 'store'])->name('ownerships.store');
        Route::patch('ownerships/{ownership}', [OwnershipController::class, 'update'])->name('ownerships.update');
        Route::delete('ownerships/{ownership}', [OwnershipController::class, 'destroy'])->name('ownerships.destroy');

        Route::get('activity', [PropertyActivityController::class, 'index'])->name('activity.index');

        Route::get('crm-connections', [CrmConnectionController::class, 'index'])->name('crm-connections.index');
        Route::get('crm-connections/create', [CrmConnectionController::class, 'create'])->name('crm-connections.create');
        Route::post('crm-connections', [CrmConnectionController::class, 'store'])->name('crm-connections.store');
        Route::get('crm-connections/{connection}/edit', [CrmConnectionController::class, 'edit'])->name('crm-connections.edit');
        Route::patch('crm-connections/{connection}', [CrmConnectionController::class, 'update'])->name('crm-connections.update');
        Route::delete('crm-connections/{connection}', [CrmConnectionController::class, 'destroy'])->name('crm-connections.destroy');
        Route::post('crm-connections/{connection}/activate', [CrmConnectionController::class, 'activate'])->name('crm-connections.activate');
        Route::post('crm-connections/{connection}/deactivate', [CrmConnectionController::class, 'deactivate'])->name('crm-connections.deactivate');
        Route::post('crm-connections/{connection}/test', [CrmConnectionController::class, 'test'])->name('crm-connections.test');

        Route::get('imports', [DataImportController::class, 'index'])->name('imports.index');
        Route::get('imports/create', [DataImportController::class, 'create'])->name('imports.create');
        Route::post('imports', [DataImportController::class, 'store'])->name('imports.store');
        Route::post('imports/api', [DataImportController::class, 'storeFromApi'])->name('imports.api');
        Route::get('imports/{import}', [DataImportController::class, 'show'])->name('imports.show');

        Route::get('sample-data/{file}', [SampleDataController::class, 'download'])->where('file', '[a-z0-9-]+/[a-z0-9-]+\.(csv|json)')->name('sample-data.download');
    });
});

require __DIR__.'/settings.php';
require __DIR__.'/auth.php';
