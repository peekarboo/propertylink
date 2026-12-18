<?php

namespace App\Crm\Providers;

use App\Crm\Contracts\CrmAdapter;
use App\Crm\Data\ConnectionTestResult;
use App\Crm\Exceptions\CrmApiException;
use App\Crm\Exceptions\MappingException;
use App\Enums\ImportSourceType;
use App\Enums\PropertyStatus;
use App\Models\CrmConnection;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\Client\PendingRequest;
use Illuminate\Support\Facades\Http;

abstract class BaseAdapter implements CrmAdapter
{
    /** @return iterable<int, array<string, mixed>> */
    abstract protected function readCsv(string $path): iterable;

    /** @return iterable<int, array<string, mixed>> */
    abstract protected function readJson(string $path): iterable;

    public function readFile(string $path, ImportSourceType $type): iterable
    {
        return match ($type) {
            ImportSourceType::Csv => $this->readCsv($path),
            ImportSourceType::Json => $this->readJson($path),
            ImportSourceType::Api => throw new \InvalidArgumentException('API imports are fetched, not read from a file.'),
        };
    }

    public function defaultBaseUrl(): string
    {
        return rtrim((string) config('crm.simulator.base_url'), '/').'/'.$this->provider()->value;
    }

    public function testConnection(CrmConnection $connection): ConnectionTestResult
    {
        try {
            $page = $this->fetchPage($connection);

            return new ConnectionTestResult(
                true,
                sprintf('Connected to %s successfully.', $this->provider()->label()),
                $page->total ?? count($page->records),
            );
        } catch (CrmApiException $e) {
            return new ConnectionTestResult(false, $e->getMessage());
        }
    }

    protected function http(CrmConnection $connection): PendingRequest
    {
        return Http::baseUrl(rtrim($connection->base_url ?: $this->defaultBaseUrl(), '/'))
            ->acceptJson()
            ->timeout((int) config('crm.http_timeout', 20));
    }

    protected function credential(CrmConnection $connection, string $key): ?string
    {
        $value = $connection->credentials[$key] ?? null;

        return is_string($value) && $value !== '' ? $value : null;
    }

    /**
     * Perform a GET and return the decoded body, translating failures into CrmApiException.
     *
     * @return array<string, mixed>
     */
    protected function getJson(PendingRequest $request, string $url, array $query = []): array
    {
        try {
            $response = $request->get($url, $query);
        } catch (ConnectionException $e) {
            throw new CrmApiException(sprintf('Could not reach %s: %s', $this->provider()->label(), $e->getMessage()), previous: $e);
        }

        if ($response->status() === 401 || $response->status() === 403) {
            throw new CrmApiException(sprintf('%s rejected the credentials (HTTP %d).', $this->provider()->label(), $response->status()));
        }

        if ($response->failed()) {
            throw new CrmApiException(sprintf('%s returned HTTP %d.', $this->provider()->label(), $response->status()));
        }

        $body = $response->json();

        if (! is_array($body)) {
            throw new CrmApiException(sprintf('%s returned a response that was not JSON.', $this->provider()->label()));
        }

        return $body;
    }

    protected function requireCredentials(CrmConnection $connection, string ...$keys): void
    {
        $missing = array_filter($keys, fn ($key) => $this->credential($connection, $key) === null);

        if ($missing) {
            throw new CrmApiException('Missing credentials: '.implode(', ', $missing).'.');
        }
    }

    protected function mapStatus(?string $external, ?string $context = null): PropertyStatus
    {
        $key = $context !== null ? $context.':'.$external : (string) $external;

        return $this->statusMap()[$key]
            ?? throw MappingException::because(sprintf('Unrecognised %s status "%s".', $this->provider()->label(), $external ?? ''));
    }

    /**
     * @template TEnum
     *
     * @param  array<string, TEnum>  $map
     * @return TEnum|null
     */
    protected function mapOptional(array $map, ?string $value, string $field): mixed
    {
        if ($value === null || $value === '') {
            return null;
        }

        return $map[$value] ?? throw MappingException::because(sprintf('Unrecognised %s value "%s".', $field, $value));
    }
}
