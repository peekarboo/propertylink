<?php

namespace App\Http\Controllers;

use App\Services\Dashboard\DashboardStats;
use Inertia\Inertia;
use Inertia\Response;

class DashboardController extends Controller
{
    public function __invoke(DashboardStats $stats): Response
    {
        return Inertia::render('Dashboard', [
            'stats' => $stats->summary(),
            'recentActivity' => $stats->recentActivity(),
            'recentImports' => $stats->recentImports(),
        ]);
    }
}
