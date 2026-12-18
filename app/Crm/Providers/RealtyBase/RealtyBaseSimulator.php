<?php

namespace App\Crm\Providers\RealtyBase;

use App\Crm\Providers\BaseSimulator;
use Illuminate\Http\Request;

/**
 * Simulated RealtyBase OData API: HTTP Basic auth, $top / $skip paging with @odata.nextLink.
 */
class RealtyBaseSimulator extends BaseSimulator
{
    public function authenticate(Request $request): ?string
    {
        $user = (string) $request->getUser();
        $password = (string) $request->getPassword();

        return preg_match('/^[A-Za-z0-9._-]{3,}$/', $user) && str_starts_with($password, 'rb-sandbox-') && strlen($password) >= 15
            ? strtolower($user)
            : null;
    }

    public function page(Request $request, array $records): array
    {
        $top = $this->clamp($request->query('$top'), 25, 1, 100);
        $skip = $this->clamp($request->query('$skip'), 0, 0, PHP_INT_MAX);
        $body = ['@odata.context' => $request->url().'/$metadata#Properties'];

        if (filter_var($request->query('$count'), FILTER_VALIDATE_BOOLEAN)) {
            $body['@odata.count'] = count($records);
        }

        $body['value'] = array_slice($records, $skip, $top);

        if ($skip + $top < count($records)) {
            $body['@odata.nextLink'] = $this->url($request, ['$top' => $top, '$skip' => $skip + $top, '$count' => 'true']);
        }

        return $body;
    }
}
