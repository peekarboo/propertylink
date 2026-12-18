<?php

namespace App\Crm\Support;

use App\Crm\Exceptions\UnreadableFileException;

class JsonReader
{
    /**
     * Decode a JSON file and return the list of records found at one of the given keys
     * (or the document itself when it is a top-level list).
     *
     * @param  list<string>  $collectionKeys
     * @return list<mixed>
     */
    public static function records(string $path, array $collectionKeys): array
    {
        $contents = @file_get_contents($path);

        if ($contents === false) {
            throw new UnreadableFileException('The JSON file could not be opened.');
        }

        $contents = preg_replace('/^\xEF\xBB\xBF/', '', $contents);

        try {
            $document = json_decode($contents, true, 512, JSON_THROW_ON_ERROR);
        } catch (\JsonException $e) {
            throw new UnreadableFileException('The file is not valid JSON: '.$e->getMessage());
        }

        if (is_array($document) && array_is_list($document)) {
            return $document;
        }

        foreach ($collectionKeys as $key) {
            if (is_array($document) && isset($document[$key]) && is_array($document[$key])) {
                return array_values($document[$key]);
            }
        }

        throw new UnreadableFileException(sprintf(
            'No records were found. Expected a JSON list or an object containing "%s".',
            implode('" or "', $collectionKeys),
        ));
    }
}
