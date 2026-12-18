<?php

namespace App\Crm\Data;

/**
 * One page of raw records fetched from a CRM API.
 */
final class ApiPage
{
    /**
     * @param  list<array<string, mixed>>  $records
     */
    public function __construct(
        public array $records,
        public ?string $nextCursor,
        public ?int $total = null,
    ) {}
}
