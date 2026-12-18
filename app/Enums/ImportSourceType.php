<?php

namespace App\Enums;

enum ImportSourceType: string
{
    use HasOptions;

    case Csv = 'csv';
    case Json = 'json';
    case Api = 'api';

    public function label(): string
    {
        return match ($this) {
            self::Csv => 'CSV file',
            self::Json => 'JSON file',
            self::Api => 'CRM API',
        };
    }
}
