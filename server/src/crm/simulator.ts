import type { Request, Response } from 'express';
import { Router } from 'express';
import { config } from '../config.js';
import type { CrmProvider } from '../domain/enums.js';
import { crc32 } from '../domain/ids.js';
import { formatterFor, simulatorFor } from './registry.js';
import { PortfolioGenerator } from './synthetic/portfolio.js';
import type { RawRecord, SimulatorRequest } from './types.js';

/**
 * The records a simulated CRM account serves. Each account (derived from its credentials)
 * gets its own deterministic synthetic portfolio in the provider's native format.
 */
const cache = new Map<string, { expires: number; records: RawRecord[] }>();

export function datasetFor(provider: CrmProvider, account: string): RawRecord[] {
    const count = config.crm.recordsPerAccount;
    const seed = (crc32(`${provider}|${account}`) % 100000) + 1;
    const key = `${provider}:${seed}:${count}`;
    const cached = cache.get(key);
    if (cached && cached.expires > Date.now()) return cached.records;
    const formatter = formatterFor(provider);
    const records = new PortfolioGenerator(seed).generate(count, formatter, 20000, 40000).map((record) => formatter.toNative(record));
    cache.set(key, { expires: Date.now() + 30 * 60_000, records });
    return records;
}

export function clearSimulatorCache(): void {
    cache.clear();
}

/**
 * Local stand-ins for the three fictional CRM APIs, so API imports can be exercised
 * without any external service. Each provider authenticates and pages differently.
 */
export function simulatorRouter(): Router {
    const router = Router();
    const serve = (provider: CrmProvider) => (req: Request, res: Response) => {
        if (!config.crm.simulatorEnabled) {
            res.status(404).json({ message: 'Not found.' });
            return;
        }
        const request: SimulatorRequest = {
            url: `${req.protocol}://${req.get('host')}${req.baseUrl}${req.path}`,
            query: Object.fromEntries(Object.entries(req.query).map(([k, v]) => [k, typeof v === 'string' ? v : undefined])),
            header: (name) => req.get(name),
        };
        const simulator = simulatorFor(provider);
        const account = simulator.authenticate(request);
        if (account === null) {
            res.status(401).json({ error: 'unauthorized', message: 'Invalid or missing credentials.' });
            return;
        }
        res.json(simulator.page(request, datasetFor(provider, account)));
    };
    router.get('/estateconnect/v2/properties', serve('estateconnect'));
    router.get('/propertyflow/api/listings', serve('propertyflow'));
    router.get('/realtybase/odata/Properties', serve('realtybase'));
    return router;
}
