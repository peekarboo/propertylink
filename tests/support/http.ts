import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { Response } from 'supertest';
import request from 'supertest';
import { afterAll, beforeAll, expect } from 'vitest';
import { config } from '../../server/src/config.js';
import type { Row } from '../../server/src/db/database.js';
import { createApp } from '../../server/src/http/app.js';
import { createToken } from '../../server/src/http/core.js';
import { PASSWORD } from './factories.js';

export const app = createApp();

/**
 * Serve the app on an ephemeral port for the test file and point the CRM adapters'
 * default URL at its built-in simulator, so API imports and connection tests go
 * through real HTTP calls end to end.
 */
export function useLiveServer(): void {
    let server: Server;
    beforeAll(async () => {
        server = await new Promise<Server>((resolve) => {
            const s = app.listen(0, '127.0.0.1', () => resolve(s));
        });
        config.crm.simulatorUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}/simulated-crm`;
    });
    afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));
}

type Body = Record<string, unknown>;

/** A browser session: keeps cookies, sends the XSRF header and speaks Inertia. */
export class Browser {
    readonly agent = request.agent(app);
    private xsrf = '';

    static async as(user: Row): Promise<Browser> {
        const browser = new Browser();
        await browser.get('/login');
        const res = await browser.post('/login', { email: user.email, password: PASSWORD });
        expect(res.status, 'login should succeed').toBe(303);
        expect(res.headers.location).not.toContain('/login');
        return browser;
    }

    private remember(res: Response): Response {
        const cookies = ([] as string[]).concat(res.headers['set-cookie'] ?? []);
        for (const cookie of cookies) {
            const match = cookie.match(/^XSRF-TOKEN=([^;]*)/);
            if (match) this.xsrf = decodeURIComponent(match[1]);
        }
        return res;
    }

    /** A full page load (HTML). */
    async get(url: string): Promise<Response> {
        return this.remember(await this.agent.get(url));
    }

    /** An Inertia visit: the page object as JSON. */
    async visit(url: string): Promise<Response & { page: { component: string; props: any } }> {
        const res = this.remember(await this.agent.get(url).set('X-Inertia', 'true').set('Accept', 'text/html, application/xhtml+xml'));
        return Object.assign(res, { page: res.status === 200 && res.body?.component ? res.body : { component: '', props: {} } });
    }

    async getJson(url: string): Promise<Response> {
        return this.remember(await this.agent.get(url).set('Accept', 'application/json'));
    }

    private async send(method: 'post' | 'put' | 'patch' | 'delete', url: string, body: Body = {}, referer = '/settings/profile'): Promise<Response> {
        return this.remember(
            await this.agent[method](url)
                .set('X-Inertia', 'true')
                .set('X-XSRF-TOKEN', this.xsrf)
                .set('Referer', `http://127.0.0.1${referer}`)
                .send(body),
        );
    }

    post(url: string, body?: Body, referer?: string) {
        return this.send('post', url, body, referer);
    }
    put(url: string, body?: Body, referer?: string) {
        return this.send('put', url, body, referer);
    }
    patch(url: string, body?: Body, referer?: string) {
        return this.send('patch', url, body, referer);
    }
    delete(url: string, body?: Body, referer?: string) {
        return this.send('delete', url, body, referer);
    }

    /** Multipart upload (the import form). */
    async upload(url: string, fields: Record<string, string>, file: { name: string; content: Buffer | string } | null): Promise<Response> {
        let req = this.agent.post(url).set('X-Inertia', 'true').set('X-XSRF-TOKEN', this.xsrf).set('Referer', 'http://127.0.0.1/imports/create');
        for (const [key, value] of Object.entries(fields)) req = req.field(key, value);
        if (file) req = req.attach('file', Buffer.isBuffer(file.content) ? file.content : Buffer.from(file.content), file.name);
        return this.remember(await req);
    }

    /** Validation errors and flash messages left by the previous request (read on the next page load). */
    async flashed(): Promise<{ errors: Record<string, string>; success: string | null; error: string | null }> {
        const { page } = await this.visit('/settings/profile');
        return { errors: page.props.errors ?? {}, success: page.props.flash?.success ?? null, error: page.props.flash?.error ?? null };
    }

    async errors(): Promise<Record<string, string>> {
        return (await this.flashed()).errors;
    }
}

/** An API client holding a bearer token for the user. */
export class Api {
    constructor(
        private token: string,
        private headers: Record<string, string> = {},
    ) {}

    static as(user: Row, headers: Record<string, string> = {}): Api {
        return new Api(createToken(user.id, 'tests').plainText, headers);
    }

    private prepare(test: request.Test): request.Test {
        let t = test.set('Accept', 'application/json').set('Authorization', `Bearer ${this.token}`);
        for (const [key, value] of Object.entries(this.headers)) t = t.set(key, value);
        return t;
    }

    get(url: string, headers: Record<string, string> = {}) {
        return this.prepare(request(app).get(url)).set(headers);
    }
    post(url: string, body: Body = {}) {
        return this.prepare(request(app).post(url)).send(body);
    }
    put(url: string, body: Body = {}) {
        return this.prepare(request(app).put(url)).send(body);
    }
    patch(url: string, body: Body = {}) {
        return this.prepare(request(app).patch(url)).send(body);
    }
    delete(url: string) {
        return this.prepare(request(app).delete(url));
    }
    upload(url: string, fields: Record<string, string>, file: { name: string; content: Buffer | string }) {
        let req = this.prepare(request(app).post(url));
        for (const [key, value] of Object.entries(fields)) req = req.field(key, value);
        return req.attach('file', Buffer.isBuffer(file.content) ? file.content : Buffer.from(file.content), file.name);
    }
}
