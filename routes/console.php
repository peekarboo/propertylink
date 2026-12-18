<?php

use App\Crm\Synthetic\SampleDatasetBuilder;
use App\Support\SampleData;
use Illuminate\Support\Facades\Artisan;

Artisan::command('sample-data:generate', function (SampleDatasetBuilder $builder) {
    $entries = $builder->build(SampleData::directory());

    $this->table(['File', 'Format', 'Records'], array_map(fn ($e) => [$e['file'], $e['format'], $e['records']], $entries));
    $this->info('Synthetic sample datasets written to '.SampleData::directory());
})->purpose('Regenerate the synthetic CRM sample datasets in database/sample-data');
