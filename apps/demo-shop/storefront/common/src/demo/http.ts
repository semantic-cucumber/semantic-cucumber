import type { DemoDatabase } from './database';

export interface DemoRequest {
  readonly method: string;
  /** The route inside the service, after `/api/<service>`, without its query. */
  readonly path: string;
  readonly query: URLSearchParams;
  readonly body: unknown;
  readonly token: string | null;
}

export interface DemoResponse {
  readonly status: number;
  readonly body?: unknown;
}

/** What a handler is given: the request, its path parameters, the database it may change, the time it is. */
export interface DemoCall {
  readonly request: DemoRequest;
  readonly params: Readonly<Record<string, string>>;
  readonly database: DemoDatabase;
  readonly now: number;
}

export interface DemoRoute {
  readonly method: string;
  /** `/products/:sku/reviews`: a segment starting with a colon is a parameter. */
  readonly pattern: string;
  readonly handle: (call: DemoCall) => DemoResponse;
}

export type DemoService = readonly DemoRoute[];

export function json(status: number, body?: unknown): DemoResponse {
  return body === undefined ? { status } : { status, body };
}

export function refused(status: number, error: string): DemoResponse {
  return { status, body: { error } };
}

/** The parameters a path gives a pattern, or null when it does not match it. */
export function matchPath(pattern: string, path: string): Record<string, string> | null {
  const expected = pattern.split('/').filter(Boolean);
  const actual = path.split('/').filter(Boolean);
  if (expected.length !== actual.length) return null;
  const params: Record<string, string> = {};
  for (const [index, segment] of expected.entries()) {
    const value = actual[index]!;
    if (segment.startsWith(':')) params[segment.slice(1)] = decodeURIComponent(value);
    else if (segment !== value) return null;
  }
  return params;
}

export function route(service: DemoService, call: Omit<DemoCall, 'params'>): DemoResponse {
  for (const candidate of service) {
    if (candidate.method !== call.request.method) continue;
    const params = matchPath(candidate.pattern, call.request.path);
    if (params !== null) return candidate.handle({ ...call, params });
  }
  return refused(404, `No route ${call.request.method} ${call.request.path}.`);
}
