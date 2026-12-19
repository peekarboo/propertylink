/** A CRM API call failed (unreachable, rejected credentials, unexpected response). */
export class CrmApiError extends Error {}

/** The uploaded file cannot be read at all (not CSV/JSON, missing columns, empty). */
export class UnreadableFileError extends Error {}

/** A source record cannot be mapped onto the internal structure; the record is rejected. */
export class MappingError extends Error {
    constructor(readonly errors: string[]) {
        super(errors.join(' '));
    }

    static because(...errors: string[]): MappingError {
        return new MappingError(errors);
    }
}
