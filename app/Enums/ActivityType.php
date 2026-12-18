<?php

namespace App\Enums;

enum ActivityType: string
{
    use HasOptions;

    case PropertyCreated = 'property_created';
    case ListedForSale = 'listed_for_sale';
    case ListedForRent = 'listed_for_rent';
    case AskingPriceChanged = 'asking_price_changed';
    case StatusChanged = 'status_changed';
    case VendorAssociated = 'vendor_associated';
    case LandlordAssociated = 'landlord_associated';
    case Sold = 'property_sold';
    case Let = 'property_let';
    case Withdrawn = 'property_withdrawn';

    public function label(): string
    {
        return match ($this) {
            self::PropertyCreated => 'Property created',
            self::ListedForSale => 'Listed for sale',
            self::ListedForRent => 'Listed for rent',
            self::AskingPriceChanged => 'Asking price changed',
            self::StatusChanged => 'Status changed',
            self::VendorAssociated => 'Vendor associated',
            self::LandlordAssociated => 'Landlord associated',
            self::Sold => 'Property sold',
            self::Let => 'Property let',
            self::Withdrawn => 'Property withdrawn',
        };
    }
}
