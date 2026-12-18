<?php

namespace App\Crm\Simulator;

use App\Crm\CrmRegistry;
use App\Crm\Synthetic\PortfolioGenerator;
use App\Enums\CrmProvider;
use Illuminate\Support\Facades\Cache;

/**
 * The records a simulated CRM account serves. Each account (derived from its credentials)
 * gets its own deterministic synthetic portfolio in the provider's native format.
 */
class SimulatedDataset
{
    public function __construct(private CrmRegistry $registry) {}

    /** @return list<array<string, mixed>> */
    public function forAccount(CrmProvider $provider, string $account): array
    {
        $count = max(1, (int) config('crm.simulator.records_per_account', 120));
        $seed = (int) sprintf('%u', crc32($provider->value.'|'.$account)) % 100000 + 1;

        return Cache::remember(
            "crm-simulator:{$provider->value}:{$seed}:{$count}",
            now()->addMinutes(30),
            function () use ($provider, $seed, $count) {
                $formatter = $this->registry->formatter($provider);
                $records = (new PortfolioGenerator($seed))->generate($count, $formatter, firstPropertySequence: 20000, firstOwnerSequence: 40000);

                return array_map(fn ($record) => $formatter->toNative($record), $records);
            },
        );
    }
}
