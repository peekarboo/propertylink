<?php

namespace App\Crm\Providers\EstateConnect;

use App\Crm\Providers\BaseSimulator;
use Illuminate\Http\Request;

/**
 * Simulated EstateConnect API: bearer API key, page/pageSize pagination.
 */
class EstateConnectSimulator extends BaseSimulator
{
    public function authenticate(Request $request): ?string
    {
        $token = (string) $request->bearerToken();

        return preg_match('/^ec_sandbox_[A-Za-z0-9_]{4,}$/', $token) ? $token : null;
    }

    public function page(Request $request, array $records): array
    {
        $pageSize = $this->clamp($request->query('pageSize'), 25, 1, 100);
        $totalPages = max(1, (int) ceil(count($records) / $pageSize));
        $page = $this->clamp($request->query('page'), 1, 1, PHP_INT_MAX);

        return [
            'properties' => array_slice($records, ($page - 1) * $pageSize, $pageSize),
            'pagination' => [
                'page' => $page,
                'pageSize' => $pageSize,
                'totalPages' => $totalPages,
                'totalItems' => count($records),
            ],
        ];
    }
}
