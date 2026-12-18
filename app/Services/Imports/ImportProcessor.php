<?php

namespace App\Services\Imports;

use App\Crm\Contracts\CrmAdapter;
use App\Crm\CrmRegistry;
use App\Crm\Exceptions\CrmApiException;
use App\Crm\Exceptions\MappingException;
use App\Crm\Exceptions\UnreadableFileException;
use App\Enums\ImportSourceType;
use App\Enums\ImportStatus;
use App\Models\Company;
use App\Models\CrmConnection;
use App\Models\DataImport;
use App\Models\DataImportRow;
use App\Support\Tenancy\TenantContext;
use Illuminate\Database\QueryException;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Storage;

/**
 * Runs an import: reads the source through the provider adapter, validates each
 * record, writes it, and stores a per-record outcome and the overall totals.
 */
class ImportProcessor
{
    private const ROW_BATCH = 200;

    /** Raw payloads kept for rejected rows are trimmed to this many bytes. */
    private const MAX_PAYLOAD_BYTES = 8000;

    public function __construct(
        private CrmRegistry $registry,
        private RecordValidator $validator,
        private TenantContext $tenant,
    ) {}

    public function process(DataImport $import): DataImport
    {
        $company = Company::findOrFail($import->company_id);

        return $this->tenant->runAs($company, fn () => $this->run($import));
    }

    private function run(DataImport $import): DataImport
    {
        $import->forceFill([
            'status' => ImportStatus::Processing,
            'started_at' => now(),
            'error_message' => null,
        ])->save();

        $adapter = $this->registry->adapter($import->provider);
        $writer = app(RecordWriter::class);
        $counts = ['total' => 0, 'created' => 0, 'updated' => 0, 'unchanged' => 0, 'rejected' => 0];
        $rows = [];

        try {
            foreach ($this->records($import, $adapter) as $rowNumber => $raw) {
                $counts['total']++;
                [$outcome, $propertyId, $errors] = $this->handle($raw, $adapter, $writer, $import);
                $counts[$outcome]++;

                // Unchanged records are counted but not listed individually.
                if ($outcome !== 'unchanged') {
                    $rows[] = [
                        'data_import_id' => $import->getKey(),
                        'row_number' => $rowNumber,
                        'external_reference' => mb_substr((string) $adapter->referenceOf($raw), 0, 191) ?: null,
                        'outcome' => $outcome,
                        'property_id' => $propertyId,
                        'errors' => $errors ? json_encode($errors) : null,
                        'payload' => $outcome === DataImportRow::OUTCOME_REJECTED ? $this->payload($raw) : null,
                        'created_at' => now(),
                        'updated_at' => now(),
                    ];
                }

                if (count($rows) >= self::ROW_BATCH) {
                    DataImportRow::insert($rows);
                    $rows = [];
                    $this->saveCounts($import, $counts, $writer->stats);
                }
            }

            DataImportRow::insert($rows);

            $status = $counts['total'] === 0
                ? ImportStatus::Failed
                : ($counts['rejected'] > 0 ? ImportStatus::CompletedWithErrors : ImportStatus::Completed);

            $import->error_message = $counts['total'] === 0 ? 'The source contained no records.' : null;
            $import->status = $status;
        } catch (UnreadableFileException|CrmApiException $e) {
            DataImportRow::insert($rows);
            $import->status = ImportStatus::Failed;
            $import->error_message = $e->getMessage();
        } catch (\Throwable $e) {
            DataImportRow::insert($rows);
            Log::error('Import failed', ['import' => $import->public_id, 'exception' => $e]);
            $import->status = ImportStatus::Failed;
            $import->error_message = 'The import stopped because of an unexpected error. Records processed before the error were kept.';
        }

        $import->finished_at = now();
        $this->saveCounts($import, $counts, $writer->stats);

        if ($import->source_type === ImportSourceType::Api && $import->crm_connection_id && $import->status !== ImportStatus::Failed) {
            CrmConnection::query()->whereKey($import->crm_connection_id)->update(['last_synced_at' => now()]);
        }

        return $import;
    }

    /**
     * @return array{0: string, 1: ?int, 2: list<string>}
     */
    private function handle(array $raw, CrmAdapter $adapter, RecordWriter $writer, DataImport $import): array
    {
        try {
            $record = $adapter->toPropertyRecord($raw);
        } catch (MappingException $e) {
            return [DataImportRow::OUTCOME_REJECTED, null, $e->errors];
        }

        if ($errors = $this->validator->validate($record, $adapter)) {
            return [DataImportRow::OUTCOME_REJECTED, null, $errors];
        }

        try {
            $result = $writer->write($record, $import);
        } catch (QueryException $e) {
            Log::warning('Import record could not be saved', ['import' => $import->public_id, 'reference' => $record->externalReference, 'error' => $e->getMessage()]);

            return [DataImportRow::OUTCOME_REJECTED, null, ['The record could not be saved because it conflicts with existing data.']];
        }

        return [$result['outcome'], $result['property']->getKey(), []];
    }

    /** @return iterable<int, array<string, mixed>> */
    private function records(DataImport $import, CrmAdapter $adapter): iterable
    {
        if ($import->source_type !== ImportSourceType::Api) {
            $disk = Storage::disk('local');

            if (! $import->stored_path || ! $disk->exists($import->stored_path)) {
                throw new UnreadableFileException('The uploaded file is no longer available.');
            }

            yield from $adapter->readFile($disk->path($import->stored_path), $import->source_type);

            return;
        }

        $connection = CrmConnection::query()->find($import->crm_connection_id)
            ?? throw new CrmApiException('The CRM connection for this import no longer exists.');

        $cursor = null;
        $row = 0;
        $pages = 0;

        do {
            $page = $adapter->fetchPage($connection, $cursor);

            foreach ($page->records as $record) {
                yield ++$row => is_array($record) ? $record : ['_invalid' => $record];
            }

            $cursor = $page->nextCursor;
        } while ($cursor !== null && ++$pages < (int) config('crm.max_api_pages', 200));
    }

    private function payload(array $raw): ?string
    {
        $json = json_encode($raw, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE | JSON_PARTIAL_OUTPUT_ON_ERROR);

        if ($json === false) {
            return null;
        }

        return strlen($json) > self::MAX_PAYLOAD_BYTES ? json_encode(['_truncated' => mb_strcut($json, 0, self::MAX_PAYLOAD_BYTES)]) : $json;
    }

    private function saveCounts(DataImport $import, array $counts, array $stats): void
    {
        $import->forceFill([
            'total_records' => $counts['total'],
            'created_count' => $counts['created'],
            'updated_count' => $counts['updated'],
            'unchanged_count' => $counts['unchanged'],
            'rejected_count' => $counts['rejected'],
            'summary' => $stats,
        ])->save();
    }
}
