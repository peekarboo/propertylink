<?php

namespace App\Crm;

use App\Crm\Contracts\CrmAdapter;
use App\Crm\Contracts\CrmSampleFormatter;
use App\Crm\Contracts\CrmSimulator;
use App\Crm\Providers\EstateConnect;
use App\Crm\Providers\PropertyFlow;
use App\Crm\Providers\RealtyBase;
use App\Enums\CrmProvider;

/**
 * The single place where provider identifiers are bound to their implementations.
 * Adding a provider means adding a folder under App\Crm\Providers and a line here.
 */
class CrmRegistry
{
    /** @var array<string, array{adapter: class-string<CrmAdapter>, formatter: class-string<CrmSampleFormatter>, simulator: class-string<CrmSimulator>}> */
    private const PROVIDERS = [
        'estateconnect' => [
            'adapter' => EstateConnect\EstateConnectAdapter::class,
            'formatter' => EstateConnect\EstateConnectFormatter::class,
            'simulator' => EstateConnect\EstateConnectSimulator::class,
        ],
        'propertyflow' => [
            'adapter' => PropertyFlow\PropertyFlowAdapter::class,
            'formatter' => PropertyFlow\PropertyFlowFormatter::class,
            'simulator' => PropertyFlow\PropertyFlowSimulator::class,
        ],
        'realtybase' => [
            'adapter' => RealtyBase\RealtyBaseAdapter::class,
            'formatter' => RealtyBase\RealtyBaseFormatter::class,
            'simulator' => RealtyBase\RealtyBaseSimulator::class,
        ],
    ];

    public function adapter(CrmProvider|string $provider): CrmAdapter
    {
        return app($this->binding($provider)['adapter']);
    }

    public function formatter(CrmProvider|string $provider): CrmSampleFormatter
    {
        return app($this->binding($provider)['formatter']);
    }

    public function simulator(CrmProvider|string $provider): CrmSimulator
    {
        return app($this->binding($provider)['simulator']);
    }

    /** @return list<CrmAdapter> */
    public function adapters(): array
    {
        return array_map(fn (CrmProvider $p) => $this->adapter($p), CrmProvider::cases());
    }

    /**
     * Provider metadata for the UI and API.
     *
     * @return list<array<string, mixed>>
     */
    public function describe(): array
    {
        return array_map(fn (CrmAdapter $adapter) => [
            'value' => $adapter->provider()->value,
            'label' => $adapter->provider()->label(),
            'description' => $adapter->description(),
            'credential_fields' => $adapter->credentialFields(),
            'default_base_url' => $adapter->defaultBaseUrl(),
            'example_reference' => $adapter->exampleReference(),
            'statuses' => collect($adapter->statusMap())->map(fn ($status, $external) => [
                'external' => (string) $external,
                'internal' => $status->value,
                'label' => $status->label(),
            ])->values()->all(),
        ], $this->adapters());
    }

    private function binding(CrmProvider|string $provider): array
    {
        $key = $provider instanceof CrmProvider ? $provider->value : $provider;

        return self::PROVIDERS[$key] ?? throw new \InvalidArgumentException("Unknown CRM provider [{$key}].");
    }
}
