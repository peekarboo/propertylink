<?php

namespace App\Http\Requests;

use App\Crm\CrmRegistry;
use App\Enums\CrmProvider;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\Rule;

class CrmConnectionRequest extends FormRequest
{
    public function authorize(): bool
    {
        return Gate::allows('manage-connections');
    }

    public function rules(): array
    {
        $connection = $this->route('connection');
        $provider = CrmProvider::tryFrom((string) $this->input('provider', $connection?->provider?->value));
        $providerChanged = $connection && $provider !== $connection->provider;

        $rules = [
            'provider' => [$connection ? 'sometimes' : 'required', Rule::enum(CrmProvider::class)],
            'name' => [$connection ? 'sometimes' : 'required', 'string', 'max:191'],
            'base_url' => ['nullable', 'url:http,https', 'max:255'],
            'account_reference' => ['nullable', 'string', 'max:191'],
            'credentials' => [$connection && ! $providerChanged ? 'sometimes' : 'required', 'array'],
            'activate' => ['sometimes', 'boolean'],
        ];

        if ($provider) {
            foreach (app(CrmRegistry::class)->adapter($provider)->credentialFields() as $field) {
                // On update, leaving a credential blank keeps the stored value.
                $rules['credentials.'.$field['key']] = [
                    $connection && ! $providerChanged ? 'nullable' : 'required',
                    'string',
                    'max:255',
                ];
            }
        }

        return $rules;
    }

    public function attributes(): array
    {
        $provider = CrmProvider::tryFrom((string) $this->input('provider', $this->route('connection')?->provider?->value));

        if (! $provider) {
            return [];
        }

        return collect(app(CrmRegistry::class)->adapter($provider)->credentialFields())
            ->mapWithKeys(fn ($field) => ['credentials.'.$field['key'] => strtolower($field['label'])])
            ->all();
    }

    /** @return array<string, string> credential values to store, merged with existing ones on update */
    public function credentials(): array
    {
        $connection = $this->route('connection');
        $provider = CrmProvider::from($this->input('provider', $connection?->provider?->value));
        $allowed = array_column(app(CrmRegistry::class)->adapter($provider)->credentialFields(), 'key');
        $submitted = array_filter(array_intersect_key((array) $this->input('credentials', []), array_flip($allowed)), fn ($v) => filled($v));
        $existing = $connection && $connection->provider === $provider ? (array) $connection->credentials : [];

        return array_intersect_key(array_merge($existing, $submitted), array_flip($allowed));
    }
}
