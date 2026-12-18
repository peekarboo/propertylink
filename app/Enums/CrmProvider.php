<?php

namespace App\Enums;

/**
 * The fictional CRM providers the platform integrates with. Provider-specific
 * behaviour lives in App\Crm\Providers; this enum is only the identifier.
 */
enum CrmProvider: string
{
    use HasOptions;

    case EstateConnect = 'estateconnect';
    case PropertyFlow = 'propertyflow';
    case RealtyBase = 'realtybase';

    public function label(): string
    {
        return match ($this) {
            self::EstateConnect => 'EstateConnect',
            self::PropertyFlow => 'PropertyFlow',
            self::RealtyBase => 'RealtyBase',
        };
    }
}
