<?php

namespace App\Enums;

enum Tenure: string
{
    use HasOptions;

    case Freehold = 'freehold';
    case Leasehold = 'leasehold';
    case ShareOfFreehold = 'share_of_freehold';
    case Commonhold = 'commonhold';

    public function label(): string
    {
        return match ($this) {
            self::Freehold => 'Freehold',
            self::Leasehold => 'Leasehold',
            self::ShareOfFreehold => 'Share of freehold',
            self::Commonhold => 'Commonhold',
        };
    }
}
