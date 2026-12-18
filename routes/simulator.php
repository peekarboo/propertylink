<?php

use App\Http\Controllers\Simulator\SimulatedCrmController;
use Illuminate\Support\Facades\Route;

/*
| Simulated external CRM APIs (fictional providers) for local integration testing.
*/

Route::prefix('simulated-crm')->name('simulator.')->group(function () {
    Route::get('estateconnect/v2/properties', [SimulatedCrmController::class, 'estateConnect'])->name('estateconnect');
    Route::get('propertyflow/api/listings', [SimulatedCrmController::class, 'propertyFlow'])->name('propertyflow');
    Route::get('realtybase/odata/Properties', [SimulatedCrmController::class, 'realtyBase'])->name('realtybase');
});
