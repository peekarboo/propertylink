<?php

namespace App\Crm\Exceptions;

use RuntimeException;

/**
 * Thrown by an adapter when a source record cannot be mapped onto the internal structure.
 * The record is rejected and the messages are reported in the import results.
 */
class MappingException extends RuntimeException
{
    /** @param  list<string>  $errors */
    public function __construct(public readonly array $errors)
    {
        parent::__construct(implode(' ', $errors));
    }

    public static function because(string ...$errors): self
    {
        return new self(array_values($errors));
    }
}
