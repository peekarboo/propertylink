<?php

namespace App\Enums;

enum PropertyType: string
{
    use HasOptions;

    case Detached = 'detached';
    case SemiDetached = 'semi_detached';
    case Terraced = 'terraced';
    case EndOfTerrace = 'end_of_terrace';
    case Bungalow = 'bungalow';
    case Cottage = 'cottage';
    case Flat = 'flat';
    case Maisonette = 'maisonette';
    case Studio = 'studio';
    case Other = 'other';

    public function label(): string
    {
        return match ($this) {
            self::Detached => 'Detached house',
            self::SemiDetached => 'Semi-detached house',
            self::Terraced => 'Terraced house',
            self::EndOfTerrace => 'End of terrace house',
            self::Bungalow => 'Bungalow',
            self::Cottage => 'Cottage',
            self::Flat => 'Flat',
            self::Maisonette => 'Maisonette',
            self::Studio => 'Studio',
            self::Other => 'Other',
        };
    }

    public function isFlat(): bool
    {
        return in_array($this, [self::Flat, self::Maisonette, self::Studio], true);
    }
}
