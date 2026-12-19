import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { Router } from 'express';

type Method = 'get' | 'post' | 'put' | 'patch' | 'delete';
type Handler = (req: Request, res: Response, next: NextFunction) => unknown;

interface NamedRoute {
    uri: string;
    methods: string[];
    parameters: string[];
}

/** Every named route, in Ziggy's format, so the Vue pages can call route('name', params). */
const named: Record<string, NamedRoute> = {};

/** "/properties/:property" -> "properties/{property}"; "/sample-data/*file" -> "sample-data/{file}". */
function toUri(path: string): { uri: string; parameters: string[] } {
    const parameters: string[] = [];
    const uri = path.replace(/^\//, '').replace(/[:*]([A-Za-z_]+)/g, (_, name: string) => {
        parameters.push(name);
        return `{${name}}`;
    });
    return { uri: uri || '/', parameters };
}

/**
 * A router that records route names. Handlers may be async; errors reach the
 * error handler (Express 5 forwards rejected promises).
 */
export class Routes {
    readonly router = Router();
    /** Middleware added with use(): it runs before each route declared after it (not for unmatched paths). */
    private middleware: (Handler | RequestHandler)[] = [];

    constructor(private prefix = '') {}

    private add(method: Method, name: string | null, path: string, handlers: (Handler | RequestHandler)[]): this {
        if (name) {
            const { uri, parameters } = toUri(this.prefix + path);
            const existing = named[name];
            const methods = method === 'get' ? ['GET', 'HEAD'] : [method.toUpperCase()];
            named[name] =
                existing && existing.uri === uri ? { ...existing, methods: [...existing.methods, ...methods] } : { uri, methods, parameters };
        }
        this.router[method](path, ...([...this.middleware, ...handlers] as RequestHandler[]));
        return this;
    }

    get(name: string | null, path: string, ...handlers: (Handler | RequestHandler)[]) {
        return this.add('get', name, path, handlers);
    }
    post(name: string | null, path: string, ...handlers: (Handler | RequestHandler)[]) {
        return this.add('post', name, path, handlers);
    }
    put(name: string | null, path: string, ...handlers: (Handler | RequestHandler)[]) {
        return this.add('put', name, path, handlers);
    }
    patch(name: string | null, path: string, ...handlers: (Handler | RequestHandler)[]) {
        return this.add('patch', name, path, handlers);
    }
    delete(name: string | null, path: string, ...handlers: (Handler | RequestHandler)[]) {
        return this.add('delete', name, path, handlers);
    }

    use(...handlers: (Handler | RequestHandler)[]) {
        this.middleware.push(...handlers);
        return this;
    }
}

/** The Ziggy configuration for the current request's origin. */
export function ziggy(req: Request) {
    const origin = `${req.protocol}://${req.get('host')}`;
    const port = Number(req.get('host')?.split(':')[1]) || null;
    return { url: origin, port, defaults: {}, routes: named, location: `${origin}${req.originalUrl}` };
}

/** Build a relative URL for a named route: url('properties.show', { property: id }). */
export function url(name: string, params: Record<string, string | number> = {}, query: Record<string, string | number | undefined> = {}): string {
    const route = named[name];
    if (!route) throw new Error(`Route [${name}] is not defined.`);
    const path = route.uri.replace(/\{([A-Za-z_]+)\}/g, (_, key: string) => {
        if (params[key] === undefined) throw new Error(`Missing parameter [${key}] for route [${name}].`);
        return encodeURIComponent(String(params[key]));
    });
    const search = new URLSearchParams(Object.entries(query).filter(([, v]) => v !== undefined && v !== '') as [string, string][]).toString();
    return `/${path === '/' ? '' : path}${search ? `?${search}` : ''}`;
}

export const routeNames = () => Object.keys(named);
