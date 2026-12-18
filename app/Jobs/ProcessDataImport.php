<?php

namespace App\Jobs;

use App\Enums\ImportStatus;
use App\Models\DataImport;
use App\Services\Imports\ImportProcessor;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;

class ProcessDataImport implements ShouldQueue
{
    use Queueable;

    public int $tries = 1;

    public int $timeout = 900;

    public function __construct(public int $importId) {}

    public function handle(ImportProcessor $processor): void
    {
        // Loaded without the tenant scope; the processor then runs inside the import's company.
        $import = DataImport::withoutGlobalScopes()->find($this->importId);

        if (! $import || $import->status->isFinished()) {
            return;
        }

        $processor->process($import);
    }

    public function failed(?\Throwable $exception): void
    {
        DataImport::withoutGlobalScopes()->whereKey($this->importId)
            ->whereIn('status', [ImportStatus::Pending->value, ImportStatus::Processing->value])
            ->update([
                'status' => ImportStatus::Failed->value,
                'error_message' => 'The import job did not complete. Please try again.',
                'finished_at' => now(),
            ]);
    }
}
