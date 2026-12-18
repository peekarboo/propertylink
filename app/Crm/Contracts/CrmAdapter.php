<?php

namespace App\Crm\Contracts;

use App\Crm\Data\ApiPage;
use App\Crm\Data\ConnectionTestResult;
use App\Crm\Data\PropertyRecord;
use App\Crm\Exceptions\CrmApiException;
use App\Crm\Exceptions\MappingException;
use App\Enums\CrmProvider;
use App\Enums\ImportSourceType;
use App\Enums\PropertyStatus;
use App\Models\CrmConnection;

/**
 * Everything the core application knows about a CRM provider goes through this contract.
 * Field names, identifier formats, address shapes and status conventions stay inside the adapter.
 */
interface CrmAdapter
{
    public function provider(): CrmProvider;

    public function description(): string;

    /**
     * Credential fields required to connect to this provider's API.
     *
     * @return list<array{key: string, label: string, secret: bool, help?: string}>
     */
    public function credentialFields(): array;

    /** Default API base URL (the local simulator unless configured otherwise). */
    public function defaultBaseUrl(): string;

    /** Regular expression every external property reference from this provider must match. */
    public function propertyReferencePattern(): string;

    /** A human-readable example of this provider's property reference format. */
    public function exampleReference(): string;

    /**
     * The provider's status vocabulary mapped onto the platform's statuses.
     *
     * @return array<string, PropertyStatus>
     */
    public function statusMap(): array;

    /**
     * Read a CSV or JSON export into raw provider records.
     *
     * @return iterable<int, array<string, mixed>> keyed by the 1-based source row/record number
     */
    public function readFile(string $path, ImportSourceType $type): iterable;

    /**
     * Convert one raw provider record into the platform's internal structure.
     *
     * @throws MappingException
     */
    public function toPropertyRecord(array $raw): PropertyRecord;

    /** Best-effort external reference for a raw record, used when reporting rejected rows. */
    public function referenceOf(array $raw): ?string;

    /** @throws CrmApiException */
    public function fetchPage(CrmConnection $connection, ?string $cursor = null): ApiPage;

    public function testConnection(CrmConnection $connection): ConnectionTestResult;
}
