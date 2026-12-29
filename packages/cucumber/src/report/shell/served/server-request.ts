import { sayNoRight } from './no-right-notice';
import { PAGE_KEY_NAME, RIGHT_HEADER } from './page-right';

/** Read at each request: a page left open takes the key a newer one received. */
export function pageKeyHeaders(): Record<string, string> {
  try {
    const key = localStorage.getItem(PAGE_KEY_NAME);
    return key === null ? {} : { [RIGHT_HEADER]: key };
  } catch {
    return {};
  }
}

/** The one way a page asks its server to act: with the right it holds, and a word to the reader when it holds none. */
export async function serverRequest(address: string, request: RequestInit = {}): Promise<Response> {
  const response = await serverReading(address, request);
  if (response.status === 401) sayNoRight();
  return response;
}

/** What a page asks by itself: a reader who clicked nothing is told of no refusal. */
export function serverReading(address: string, request: RequestInit = {}): Promise<Response> {
  return fetch(address, { ...request, headers: { ...(request.headers as Record<string, string> | undefined), ...pageKeyHeaders() } });
}

export function postJson(address: string, body: unknown): Promise<Response> {
  return serverRequest(address, jsonPosted(body));
}

export function postJsonUnasked(address: string, body: unknown): Promise<Response> {
  return serverReading(address, jsonPosted(body));
}

function jsonPosted(body: unknown): RequestInit {
  return { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) };
}
