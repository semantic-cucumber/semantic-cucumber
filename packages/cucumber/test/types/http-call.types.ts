import type { Adapters } from '@semantic-cucumber/system/adapters';
import type { HttpClient, HttpResponse } from '../../src/index';

/** Compiled, never run: a `@ts-expect-error` that stops being true becomes an error itself. */
declare const http: HttpClient;

export async function readsTheBodyItTyped(): Promise<void> {
  const response: HttpResponse<{ token?: string }> = await http.call<{ token?: string }>();
  const token: string | undefined = response.body.token;
  const status: number = response.status;
  const location: string | undefined = response.headers.location;
  const cookies: readonly string[] | undefined = response.headers['set-cookie'];
  const custom: string | readonly string[] | undefined = response.headers['x-request-id'];
  void [token, status, location, cookies, custom];

  // @ts-expect-error — the body is typed by the call, not left to guess.
  const wrong: number = response.body.token;
  void wrong;
}

// @ts-expect-error — a transport answers a status, the headers and the body.
export const partial: Adapters.SendRequest = async () => ({ status: 200 });
