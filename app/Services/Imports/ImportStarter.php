<?php

namespace App\Services\Imports;

use App\Enums\CrmProvider;
use App\Enums\ImportSourceType;
use App\Enums\ImportStatus;
use App\Jobs\ProcessDataImport;
use App\Models\Company;
use App\Models\CrmConnection;
use App\Models\DataImport;
use App\Models\User;
use Illuminate\Http\UploadedFile;
use Illuminate\Validation\ValidationException;

/**
 * Creates import records and dispatches them for processing.
 */
class ImportStarter
{
    public function fromFile(Company $company, ?User $user, CrmProvider $provider, UploadedFile $file, ?ImportSourceType $type = null): DataImport
    {
        $type ??= static::detectType($file);
        $active = $company->activeCrmConnection;

        $import = DataImport::create([
            'company_id' => $company->getKey(),
            'user_id' => $user?->getKey(),
            'crm_connection_id' => $active?->provider === $provider ? $active->getKey() : null,
            'provider' => $provider,
            'source_type' => $type,
            'original_filename' => mb_substr($file->getClientOriginalName(), 0, 191),
            'status' => ImportStatus::Pending,
        ]);

        try {
            $import->stored_path = $file->storeAs(
                'imports/'.$company->public_id,
                $import->public_id.'.'.$type->value,
                'local',
            );
            $import->save();
        } catch (\Throwable $e) {
            // Leave no pending import behind for a file that was never stored.
            $import->delete();

            throw $e;
        }

        ProcessDataImport::dispatch($import->getKey());

        return $import->refresh();
    }

    public function fromApi(Company $company, ?User $user, ?CrmConnection $connection = null): DataImport
    {
        $connection ??= $company->activeCrmConnection;

        if (! $connection || ! $connection->is_active) {
            throw ValidationException::withMessages([
                'crm_connection' => 'This company has no active CRM connection to import from.',
            ]);
        }

        $import = DataImport::create([
            'company_id' => $company->getKey(),
            'user_id' => $user?->getKey(),
            'crm_connection_id' => $connection->getKey(),
            'provider' => $connection->provider,
            'source_type' => ImportSourceType::Api,
            'status' => ImportStatus::Pending,
        ]);

        ProcessDataImport::dispatch($import->getKey());

        return $import->refresh();
    }

    public static function detectType(UploadedFile $file): ImportSourceType
    {
        return strtolower($file->getClientOriginalExtension()) === 'json'
            ? ImportSourceType::Json
            : ImportSourceType::Csv;
    }
}
