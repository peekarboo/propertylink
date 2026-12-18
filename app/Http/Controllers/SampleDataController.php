<?php

namespace App\Http\Controllers;

use App\Support\SampleData;
use Symfony\Component\HttpFoundation\BinaryFileResponse;

class SampleDataController extends Controller
{
    public function download(string $file): BinaryFileResponse
    {
        $path = SampleData::path($file);

        abort_if($path === null, 404);

        return response()->download($path, basename($file));
    }
}
