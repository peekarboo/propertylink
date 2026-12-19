import { config } from '../config.js';
import { db, now } from '../db/database.js';
import { processImport } from './imports/processor.js';

/**
 * A minimal persistent job queue for imports. Jobs are rows in the jobs table; one
 * in-process worker runs them in order, so imports never block the request that
 * started them. With QUEUE_CONNECTION=sync (tests) jobs run immediately instead.
 */
type Handler = (payload: Record<string, any>) => Promise<unknown>;

const handlers: Record<string, Handler> = {
    'process-import': ({ importId }) => processImport(importId),
};

let running = false;
let timer: NodeJS.Timeout | null = null;

export async function dispatch(type: keyof typeof handlers, payload: Record<string, unknown>): Promise<void> {
    if (config.queue === 'sync') {
        await run(type, payload);
        return;
    }
    db().insert('jobs', { type, payload: JSON.stringify(payload), status: 'pending', created_at: now(), updated_at: now() });
    setImmediate(() => void work());
}

async function run(type: string, payload: Record<string, any>): Promise<void> {
    try {
        await handlers[type](payload);
    } catch (error) {
        console.error(`Job ${type} failed:`, error);
        if (type === 'process-import') {
            db().run(
                "UPDATE data_imports SET status = 'failed', error_message = ?, finished_at = ? WHERE id = ? AND status IN ('pending', 'processing')",
                ['The import job did not complete. Please try again.', now(), payload.importId],
            );
        }
        throw error;
    }
}

/** Claim and run pending jobs until none are left. */
export async function work(): Promise<void> {
    if (running) return;
    running = true;
    try {
        for (;;) {
            const job = db().get("SELECT * FROM jobs WHERE status = 'pending' ORDER BY id LIMIT 1");
            if (!job) break;
            db().update('jobs', job.id, { status: 'running', attempts: job.attempts + 1, updated_at: now() });
            try {
                await run(job.type, JSON.parse(job.payload));
                db().run('DELETE FROM jobs WHERE id = ?', [job.id]);
            } catch (error) {
                db().update('jobs', job.id, { status: 'failed', error: String(error), updated_at: now() });
            }
        }
    } finally {
        running = false;
    }
}

/**
 * Start the worker. Jobs left "running" by a previous process that stopped mid-way
 * are marked failed, together with their imports, so nothing stays stuck.
 */
export function startWorker(intervalMs = 2000): void {
    const stuck = db().all("SELECT * FROM jobs WHERE status = 'running'");
    for (const job of stuck) {
        db().update('jobs', job.id, { status: 'failed', error: 'Interrupted by a restart.', updated_at: now() });
        const { importId } = JSON.parse(job.payload);
        db().run(
            "UPDATE data_imports SET status = 'failed', error_message = ?, finished_at = ? WHERE id = ? AND status IN ('pending', 'processing')",
            ['The import was interrupted because the application restarted. Please try again.', now(), importId],
        );
    }
    timer = setInterval(() => void work(), intervalMs);
    timer.unref();
    void work();
}

export function stopWorker(): void {
    if (timer) clearInterval(timer);
    timer = null;
}
