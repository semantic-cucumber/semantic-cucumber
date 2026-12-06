import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';

export interface JsonRequest {
  readonly method: string;
  readonly path: string;
  readonly authorization?: string;
  /** The Idempotency-Key a client sends to get a request's first answer back rather than act twice. */
  readonly idempotencyKey?: string;
  readonly body: unknown;
  /** The query string, one value per name; absent when the request has none. */
  readonly query?: Readonly<Record<string, string>>;
}

export interface JsonResponse {
  readonly status: number;
  readonly headers?: Readonly<Record<string, string>>;
  readonly body: unknown;
}

export type JsonHandler = (request: JsonRequest) => Promise<JsonResponse>;

/** Answers a request that is no JSON exchange, such as a stream; false leaves it to the JSON handler. */
export type StreamHandler = (incoming: IncomingMessage, outgoing: ServerResponse) => boolean;

export function startJsonServer(port: number, handle: JsonHandler, stream?: StreamHandler): Server {
  const server = createServer((incoming, outgoing) => {
    if (stream?.(incoming, outgoing) === true) return;
    readJsonRequest(incoming)
      .then(handle)
      .catch((error: unknown): JsonResponse => {
        console.error(error);
        return { status: 500, body: { error: String(error) } };
      })
      .then(({ status, headers, body }) => {
        outgoing.writeHead(status, { 'Content-Type': 'application/json', ...headers });
        outgoing.end(JSON.stringify(body));
      });
  });
  return server.listen(port);
}

async function readJsonRequest(incoming: IncomingMessage): Promise<JsonRequest> {
  const chunks: Buffer[] = [];
  for await (const chunk of incoming) chunks.push(chunk as Buffer);
  const text = Buffer.concat(chunks).toString('utf8');

  const request = requestOf(incoming.method ?? 'GET', incoming.url ?? '/', incoming.headers.authorization, text);
  const idempotencyKey = incoming.headers['idempotency-key'];
  return typeof idempotencyKey === 'string' ? { ...request, idempotencyKey } : request;
}

/** The request a handler receives: its path and query apart, its body read as JSON. */
export function requestOf(method: string, target: string, authorization: string | undefined, text: string): JsonRequest {
  const url = new URL(target, 'http://localhost');
  return {
    method,
    path: url.pathname,
    authorization,
    body: parseJsonOrUndefined(text),
    ...(url.search === '' ? {} : { query: Object.fromEntries(url.searchParams) }),
  };
}

// A malformed body reaches the handler as `undefined`, so validation stays a
// business answer (400) rather than a transport crash (500).
export function parseJsonOrUndefined(text: string): unknown {
  if (text === '') return undefined;
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}
