<?php

namespace App\Enums;

/**
 * The platform's own status vocabulary. Every CRM adapter maps its provider's
 * status convention onto these values.
 */
enum PropertyStatus: string
{
    use HasOptions;

    case Valuation = 'valuation';
    case ForSale = 'for_sale';
    case UnderOffer = 'under_offer';
    case SoldSubjectToContract = 'sold_stc';
    case Sold = 'sold';
    case ToLet = 'to_let';
    case LetAgreed = 'let_agreed';
    case Let = 'let';
    case Withdrawn = 'withdrawn';

    public function label(): string
    {
        return match ($this) {
            self::Valuation => 'Valuation',
            self::ForSale => 'For sale',
            self::UnderOffer => 'Under offer',
            self::SoldSubjectToContract => 'Sold STC',
            self::Sold => 'Sold',
            self::ToLet => 'To let',
            self::LetAgreed => 'Let agreed',
            self::Let => 'Let',
            self::Withdrawn => 'Withdrawn',
        };
    }

    public function isSales(): bool
    {
        return in_array($this, [self::ForSale, self::UnderOffer, self::SoldSubjectToContract, self::Sold], true);
    }

    public function isLettings(): bool
    {
        return in_array($this, [self::ToLet, self::LetAgreed, self::Let], true);
    }
}
