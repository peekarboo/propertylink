<?php

namespace App\Enums;

enum OwnerType: string
{
    use HasOptions;

    case Individual = 'individual';
    case Organisation = 'organisation';

    public function label(): string
    {
        return match ($this) {
            self::Individual => 'Individual',
            self::Organisation => 'Organisation',
        };
    }
}
