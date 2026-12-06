/** What a call to a service came back with: its body when it succeeded, its status and message otherwise. */
export type ApiResult<T> =
  | { readonly ok: true; readonly status: number; readonly body: T }
  | { readonly ok: false; readonly status: number; readonly error: string };

export interface ApiRequest {
  readonly method: 'GET' | 'POST' | 'PUT' | 'DELETE';
  readonly path: string;
  readonly body?: unknown;
  readonly token?: string | null;
}

type Fetch = (input: string, init: RequestInit) => Promise<Response>;

// No gateway runs beside the app: under test the browser answers for it, in development nothing does.
const UNAVAILABLE = 503;

/**
 * Every service sits behind `/api/<service>`, followed by the route of its openapi.json — the gateway a
 * deployment would put in front of them.
 */
export async function callApi<T>(request: ApiRequest, fetcher: Fetch = fetch): Promise<ApiResult<T>> {
  let response: Response;
  try {
    response = await fetcher(request.path, initOf(request));
  } catch {
    return { ok: false, status: UNAVAILABLE, error: 'The service could not be reached.' };
  }
  const body = await jsonOf(response);
  if (response.ok && body.parsed) return { ok: true, status: response.status, body: body.value as T };
  if (response.ok) return { ok: false, status: UNAVAILABLE, error: 'The service could not be reached.' };
  return { ok: false, status: response.status, error: errorOf(body.value) ?? `The service answered ${response.status}.` };
}

function initOf(request: ApiRequest): RequestInit {
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (request.body !== undefined) headers['Content-Type'] = 'application/json';
  if (request.token) headers['Authorization'] = `Bearer ${request.token}`;
  return { method: request.method, headers, body: request.body === undefined ? undefined : JSON.stringify(request.body) };
}

// An empty body is an answer without content; anything else must be JSON, or it is not the service answering.
async function jsonOf(response: Response): Promise<{ parsed: boolean; value: unknown }> {
  const text = await response.text();
  if (text === '') return { parsed: true, value: undefined };
  if (!(response.headers.get('content-type') ?? '').includes('application/json')) return { parsed: false, value: undefined };
  try {
    return { parsed: true, value: JSON.parse(text) };
  } catch {
    return { parsed: false, value: undefined };
  }
}

function errorOf(body: unknown): string | undefined {
  if (typeof body !== 'object' || body === null) return undefined;
  const error = (body as { error?: unknown }).error;
  return typeof error === 'string' ? error : undefined;
}
