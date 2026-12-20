import { buildSampleDatasets } from '../../server/src/crm/synthetic/samples.js';

/** Generates the sample import files once, before any test file runs. */
export default function setup(): void {
    buildSampleDatasets();
}
