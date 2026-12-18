<?php

namespace App\Enums;

enum RentFrequency: string
{
    use HasOptions;

    case Monthly = 'pcm';
    case Weekly = 'pw';

    public function label(): string
    {
        return match ($this) {
            self::Monthly => 'Per calendar month',
            self::Weekly => 'Per week',
        };
    }
}
