<?php

return [

    /*
    |--------------------------------------------------------------------------
    | Simulated CRM APIs
    |--------------------------------------------------------------------------
    |
    | The three CRM providers are fictional. Their APIs are simulated by this
    | application under /simulated-crm/{provider}. The base URL is the address
    | the application uses to call itself (inside Docker this is the web container).
    |
    */

    'simulator' => [
        'enabled' => (bool) env('CRM_SIMULATOR_ENABLED', true),
        'base_url' => env('CRM_SIMULATOR_URL', rtrim((string) env('APP_URL', 'http://localhost'), '/').'/simulated-crm'),
        'records_per_account' => (int) env('CRM_SIMULATOR_RECORDS', 120),
    ],

    'http_timeout' => (int) env('CRM_HTTP_TIMEOUT', 20),

    // Safety limit on pages fetched in one API import.
    'max_api_pages' => (int) env('CRM_MAX_API_PAGES', 200),

    'upload_max_kb' => (int) env('IMPORT_UPLOAD_MAX_KB', 10240),
];
