<?php

namespace App\Actions;

use App\Crm\CrmRegistry;
use App\Crm\Data\ConnectionTestResult;
use App\Models\CrmConnection;

class TestCrmConnection
{
    public function __construct(private CrmRegistry $registry) {}

    public function handle(CrmConnection $connection): ConnectionTestResult
    {
        $result = $this->registry->adapter($connection->provider)->testConnection($connection);

        $connection->forceFill([
            'last_test_status' => $result->successful ? 'success' : 'failed',
            'last_test_message' => mb_substr($result->message, 0, 191),
            'last_tested_at' => now(),
        ])->save();

        return $result;
    }
}
