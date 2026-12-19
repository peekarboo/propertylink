import { CRM_PROVIDERS, PROPERTY_STATUSES, type CrmProvider } from '../domain/enums.js';
import { EstateConnectAdapter, EstateConnectFormatter, EstateConnectSimulator } from './providers/estateconnect.js';
import { PropertyFlowAdapter, PropertyFlowFormatter, PropertyFlowSimulator } from './providers/propertyflow.js';
import { RealtyBaseAdapter, RealtyBaseFormatter, RealtyBaseSimulator } from './providers/realtybase.js';
import type { CrmAdapter, CrmFormatter, CrmSimulator } from './types.js';

/**
 * The single place where provider identifiers are bound to their implementations.
 * Adding a provider means adding a file under crm/providers and an entry here.
 */
const PROVIDERS: Record<CrmProvider, { adapter: CrmAdapter; formatter: CrmFormatter; simulator: CrmSimulator }> = {
    estateconnect: { adapter: new EstateConnectAdapter(), formatter: new EstateConnectFormatter(), simulator: new EstateConnectSimulator() },
    propertyflow: { adapter: new PropertyFlowAdapter(), formatter: new PropertyFlowFormatter(), simulator: new PropertyFlowSimulator() },
    realtybase: { adapter: new RealtyBaseAdapter(), formatter: new RealtyBaseFormatter(), simulator: new RealtyBaseSimulator() },
};

function binding(provider: string) {
    const entry = PROVIDERS[provider as CrmProvider];
    if (!entry) throw new Error(`Unknown CRM provider [${provider}].`);
    return entry;
}

export const adapterFor = (provider: string): CrmAdapter => binding(provider).adapter;
export const formatterFor = (provider: string): CrmFormatter => binding(provider).formatter;
export const simulatorFor = (provider: string): CrmSimulator => binding(provider).simulator;
export const providers = (): CrmProvider[] => Object.keys(PROVIDERS) as CrmProvider[];

/** Provider metadata for the UI and API. */
export function describeProviders() {
    return providers().map((provider) => {
        const adapter = adapterFor(provider);
        return {
            value: provider,
            label: CRM_PROVIDERS[provider],
            description: adapter.description,
            credential_fields: adapter.credentialFields,
            default_base_url: adapter.defaultBaseUrl(),
            example_reference: adapter.exampleReference,
            statuses: Object.entries(adapter.statusMap).map(([external, internal]) => ({ external, internal, label: PROPERTY_STATUSES[internal] })),
        };
    });
}
