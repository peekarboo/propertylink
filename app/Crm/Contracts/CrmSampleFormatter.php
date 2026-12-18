<?php

namespace App\Crm\Contracts;

use App\Crm\Data\PropertyRecord;

/**
 * Renders internal records in a provider's native format. Used to produce the
 * synthetic sample datasets and to back the simulated provider APIs.
 */
interface CrmSampleFormatter
{
    public function propertyReference(int $sequence): string;

    public function ownerReference(int $sequence): string;

    /** @return array<string, mixed> */
    public function toNative(PropertyRecord $record): array;

    /** @param  list<PropertyRecord>  $records */
    public function toJsonDocument(array $records): array;

    /**
     * @param  list<PropertyRecord>  $records
     * @return list<array<string, scalar|null>> CSV rows keyed by header
     */
    public function toCsvRows(array $records): array;
}
