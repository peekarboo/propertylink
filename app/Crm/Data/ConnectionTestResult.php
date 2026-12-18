<?php

namespace App\Crm\Data;

final class ConnectionTestResult
{
    public function __construct(
        public bool $successful,
        public string $message,
        public ?int $availableRecords = null,
    ) {}
}
