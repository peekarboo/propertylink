<?php

namespace App\Http\Requests;

use App\Enums\CrmProvider;
use App\Enums\ImportSourceType;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Validator;

class ImportRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            'provider' => ['required', Rule::enum(CrmProvider::class)],
            'source_type' => ['nullable', Rule::in([ImportSourceType::Csv->value, ImportSourceType::Json->value])],
            'file' => ['required', 'file', 'max:'.config('crm.upload_max_kb', 10240), 'extensions:csv,json,txt'],
        ];
    }

    public function after(): array
    {
        return [
            function (Validator $validator) {
                $file = $this->file('file');

                if (! $file || $validator->errors()->has('file')) {
                    return;
                }

                $mime = (string) $file->getMimeType();
                $allowed = ['text/plain', 'text/csv', 'application/csv', 'application/json', 'text/json', 'application/vnd.ms-excel', 'text/x-csv'];

                if (! in_array($mime, $allowed, true)) {
                    $validator->errors()->add('file', 'The file must be a CSV or JSON text file.');
                }
            },
        ];
    }

    public function messages(): array
    {
        return [
            'file.extensions' => 'Upload a .csv or .json file.',
            'file.max' => 'The file may not be larger than :max kilobytes.',
        ];
    }

    public function sourceType(): ?ImportSourceType
    {
        return $this->filled('source_type') ? ImportSourceType::from($this->input('source_type')) : null;
    }
}
