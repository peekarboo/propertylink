import express, { type NextFunction, type Request, type Response } from 'express';
import multer from 'multer';
import path from 'node:path';
import { config } from '../config.js';
import { simulatorRouter } from '../crm/simulator.js';
import { apiRoutes } from './api.js';
import { defaultMessage, HttpError, isApi, loadSessionUser, sessions, verifyCsrf, wantsJson } from './core.js';
import { back, render, versionCheck } from './inertia.js';
import { ValidationError } from './validation.js';
import { webRoutes } from './web.js';

/** Build the Express application: static assets, the CRM simulator, the JSON API and the Inertia web app. */
export function createApp() {
    const app = express();
    app.disable('x-powered-by');
    app.set('trust proxy', 'loopback');
    app.set('query parser', 'extended');

    app.use((req: Request, res: Response, next: NextFunction) => {
        req.ctx = { user: null, company: null, session: null, token: null };
        res.set('X-Content-Type-Options', 'nosniff');
        res.set('X-Frame-Options', 'SAMEORIGIN');
        res.set('Referrer-Policy', 'strict-origin-when-cross-origin');
        next();
    });

    app.use(express.static(config.publicDir, { index: false, maxAge: '1h' }));
    app.get('/up', (_req, res) => res.json({ status: 'ok' }));

    // The simulated CRM APIs (stand-ins for the three providers) share this server.
    if (config.crm.simulatorEnabled) app.use('/simulated-crm', simulatorRouter());

    app.use(express.json({ limit: '2mb' }));
    app.use(express.urlencoded({ extended: true, limit: '2mb' }));

    // JSON API: bearer tokens, no session or CSRF.
    app.use('/api/v1', apiRoutes().router);
    app.use('/api', (_req: Request, _res: Response, next: NextFunction) => next(new HttpError(404, defaultMessage(404))));

    // Browser app: session cookie, CSRF protection, Inertia.
    app.use(sessions, loadSessionUser, verifyCsrf, versionCheck);
    app.use(webRoutes().router);

    app.use((_req: Request, _res: Response, next: NextFunction) => next(new HttpError(404, defaultMessage(404))));
    app.use(errorHandler);
    return app;
}

// Express recognises an error handler by its four parameters.
// eslint-disable-next-line @typescript-eslint/no-unused-vars
function errorHandler(error: unknown, req: Request, res: Response, _next: NextFunction): void {
    if (res.headersSent) {
        res.end();
        return;
    }
    if (error instanceof ValidationError) {
        if (wantsJson(req)) {
            res.status(422).json({ message: error.message, errors: error.errors });
            return;
        }
        // Inertia forms: redirect back with the first message for each field.
        req.ctx.session?.flash('errors', Object.fromEntries(Object.entries(error.errors).map(([k, v]) => [k, v[0]])));
        back(req, res);
        return;
    }
    let status = 500;
    let message = defaultMessage(500);
    if (error instanceof HttpError) {
        status = error.status;
        message = error.message;
    } else if (error instanceof multer.MulterError) {
        status = error.code === 'LIMIT_FILE_SIZE' ? 422 : 400;
        message = error.code === 'LIMIT_FILE_SIZE' ? `The file may not be larger than ${config.uploadMaxKb} kilobytes.` : error.message;
        if (status === 422) {
            const errors = { file: [message] };
            if (wantsJson(req)) {
                res.status(422).json({ message, errors });
            } else {
                req.ctx.session?.flash('errors', { file: message });
                back(req, res);
            }
            return;
        }
    } else if (error && typeof error === 'object' && 'type' in error && (error as { type: string }).type === 'entity.parse.failed') {
        status = 400;
        message = 'The request body is not valid JSON.';
    } else if (error && typeof error === 'object' && 'status' in error && (error as { status: number }).status === 413) {
        status = 413;
        message = defaultMessage(413);
    } else {
        console.error(error);
    }

    if (wantsJson(req) || isApi(req)) {
        res.status(status).json({ message });
        return;
    }
    if (status === 419) {
        // Expired session or missing CSRF token: send the user back to try again.
        req.ctx.session?.flash('error', message);
        back(req, res, '/login');
        return;
    }
    res.status(status);
    void render(req, res, 'Error', { status, message }).catch(() => res.type('text').send(message));
}

export const publicPath = (...parts: string[]) => path.join(config.publicDir, ...parts);
