import { config } from './environment.ts';

export interface ApiResponse {
  readonly status: number;
  readonly location: string | null;
  readonly body: unknown;
}

/** Calls the orders service as its clients do, with an optional bearer token and idempotency key. */
export async function requestOrders(
  method: string,
  path: string,
  token: string | undefined,
  body?: unknown,
  idempotencyKey?: string,
): Promise<ApiResponse> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (token !== undefined) headers['Authorization'] = `Bearer ${token}`;
  if (idempotencyKey !== undefined) headers['Idempotency-Key'] = idempotencyKey;
  const response = await fetch(`${config.ordersUrl}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  return { status: response.status, location: response.headers.get('Location'), body: text === '' ? undefined : JSON.parse(text) };
}
