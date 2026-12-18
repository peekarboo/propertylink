<?php

namespace App\Services\Activity;

use Carbon\CarbonInterface;

/**
 * Describes where changes currently being made originate from, so that the
 * activity recorded for them can carry the correct source CRM and metadata.
 */
class ActivitySource
{
    public string $source = 'manual';

    public ?int $crmConnectionId = null;

    public ?int $dataImportId = null;

    public ?int $userId = null;

    public ?CarbonInterface $eventDate = null;

    /**
     * @template T
     *
     * @param  array{source?: string, crmConnectionId?: ?int, dataImportId?: ?int, userId?: ?int, eventDate?: ?CarbonInterface}  $values
     * @param  callable(): T  $callback
     * @return T
     */
    public function runWith(array $values, callable $callback): mixed
    {
        $previous = get_object_vars($this);

        foreach ($values as $key => $value) {
            $this->{$key} = $value;
        }

        try {
            return $callback();
        } finally {
            foreach ($previous as $key => $value) {
                $this->{$key} = $value;
            }
        }
    }
}
