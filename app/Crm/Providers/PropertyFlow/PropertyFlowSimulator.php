<?php

namespace App\Crm\Providers\PropertyFlow;

use App\Crm\Providers\BaseSimulator;
use Illuminate\Http\Request;

/**
 * Simulated PropertyFlow API: X-PF-Api-Key + X-PF-Agency headers, opaque cursor pagination.
 */
class PropertyFlowSimulator extends BaseSimulator
{
    public function authenticate(Request $request): ?string
    {
        $key = (string) $request->header('X-PF-Api-Key');
        $agency = (string) $request->header('X-PF-Agency');

        return preg_match('/^pf_test_[A-Za-z0-9]{6,}$/', $key) && preg_match('/^\d{3,8}$/', $agency)
            ? $agency.':'.$key
            : null;
    }

    public function page(Request $request, array $records): array
    {
        $limit = $this->clamp($request->query('limit'), 25, 1, 100);
        $offset = 0;

        if ($cursor = $request->query('cursor')) {
            $decoded = base64_decode((string) $cursor, true);
            $offset = $decoded !== false && str_starts_with($decoded, 'offset:') ? max(0, (int) substr($decoded, 7)) : 0;
        }

        $next = $offset + $limit < count($records) ? base64_encode('offset:'.($offset + $limit)) : null;

        return [
            'data' => array_slice($records, $offset, $limit),
            'meta' => ['total' => count($records), 'limit' => $limit, 'next_cursor' => $next],
        ];
    }
}
