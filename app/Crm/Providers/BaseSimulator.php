<?php

namespace App\Crm\Providers;

use App\Crm\Contracts\CrmSimulator;
use Illuminate\Http\Request;

abstract class BaseSimulator implements CrmSimulator
{
    protected function clamp(mixed $value, int $default, int $min, int $max): int
    {
        $value = filter_var($value, FILTER_VALIDATE_INT);

        return $value === false ? $default : max($min, min($max, $value));
    }

    protected function url(Request $request, array $query): string
    {
        return $request->url().'?'.http_build_query($query);
    }
}
