import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  fillPath,
  forgetHttp,
  httpClientFor,
  useHttp,
  type HttpRequest,
} from '../../../src/runtime/systems/http-client';
import { beginScenarioTrace, endScenarioTrace } from '../../../src/model/scenario-trace';
import { executionLog } from '../../../src/runtime/observation/execution-log';
import type { Credentials } from '../../../src/runtime/actors/actor';

/** What a transport answers when the test does not look at the answer. */
const answered = (body?: unknown) => ({ status: 200, headers: {}, body });

function presenting(credentials: Credentials) {
  return async () => ({ credentials, authenticated: Object.keys(credentials).length > 0 });
}

afterEach(() => {
  forgetHttp();
  endScenarioTrace();
  executionLog.reset();
});

describe('fillPath', () => {
  it('replaces each :param with its value', () => {
    expect(fillPath('/v1/order/:orderId/shipments', { orderId: '123' })).toBe('/v1/order/123/shipments');
  });

  it('encodes the value', () => {
    expect(fillPath('/v1/x/:q', { q: 'a b' })).toBe('/v1/x/a%20b');
  });

  it('throws on a missing parameter rather than leaving a :param', () => {
    expect(() => fillPath('/v1/order/:id', {})).toThrow(/Missing parameter/);
  });

  it('refuses a name the route does not write rather than dropping its value', () => {
    expect(() => fillPath('/v1/order/:id', { id: '1', force: 'true' })).toThrow(/names no :force.*params: \{ id: …/);
  });

  it('refuses params on a route that names none', () => {
    expect(() => fillPath('/v1/orders', { id: '1' })).toThrow(/names no :id.*query/);
  });
});

describe('httpClientFor', () => {
  it('assembles the request (route + params + credentials) and hands it to send', async () => {
    const seen: HttpRequest[] = [];
    useHttp({
      send: async (request) => {
        seen.push(request);
        return answered();
      },
    });
    const http = httpClientFor({ method: 'POST', path: '/v1/order/:id/share' }, presenting({ headers: { Authorization: 'Bearer t' } }));

    await http.call({ params: { id: '9' }, body: { to: 'x' } });

    expect(seen[0]).toMatchObject({
      method: 'POST',
      path: '/v1/order/9/share',
      headers: { Authorization: 'Bearer t' },
      body: { to: 'x' },
    });
  });


  it('refuses params beside a path, which is used as written', async () => {
    useHttp({ send: async () => answered() });
    const http = httpClientFor({ method: 'GET', path: '/v1/order/:id' }, presenting({}));

    await expect(http.call({ path: '/v1/order/9', params: { id: '9' } } as never)).rejects.toThrow(/both a path and params/);
  });

  it('takes empty params beside a path, which name nothing', async () => {
    const seen: HttpRequest[] = [];
    useHttp({ send: async (request) => (seen.push(request), answered()) });

    await httpClientFor({ method: 'GET', path: '/v1/orders' }, presenting({})).call({ path: '/v1/orders/9', params: {} });

    expect(seen[0]?.path).toBe('/v1/orders/9');
  });

  it('throws clearly when no transport is connected', async () => {
    const http = httpClientFor({ method: 'GET', path: '/x' }, presenting({}));

    await expect(http.call()).rejects.toThrow(/No HTTP transport connected/);
  });
});

describe('httpClientFor — default transport', () => {
  afterEach(() => vi.unstubAllGlobals());

  function stubFetch() {
    const sent: RequestInit[] = [];
    vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => {
      sent.push(init);
      return new Response('{}', { status: 201 });
    });
    return sent;
  }

  it('serializes an object body to JSON', async () => {
    const sent = stubFetch();
    useHttp({ baseUrl: 'http://sut' });

    await httpClientFor({ method: 'POST', path: '/orders' }, presenting({})).call({ body: { sku: 'A' } });

    expect(sent[0]?.body).toBe('{"sku":"A"}');
  });

  it('refuses an already serialized body rather than encoding it twice', async () => {
    const sent = stubFetch();
    useHttp({ baseUrl: 'http://sut' });

    const call = httpClientFor({ method: 'POST', path: '/orders' }, presenting({})).call({ body: JSON.stringify({ sku: 'A' }) });

    await expect(call).rejects.toThrow(/body of POST \/orders is a string: pass the object itself.*Content-Type/s);
    expect(sent).toEqual([]);
  });

  it('lets a project transport receive a string as is', async () => {
    const seen: unknown[] = [];
    useHttp({
      send: async (request) => {
        seen.push(request.body);
        return answered();
      },
    });

    await httpClientFor({ method: 'POST', path: '/orders' }, presenting({})).call({ body: '{"sku":"A"}' });

    expect(seen).toEqual(['{"sku":"A"}']);
  });
});

describe('httpClientFor — correlation with the scenario trace', () => {
  function capture(): { seen: HttpRequest[] } {
    const seen: HttpRequest[] = [];
    useHttp({
      send: async (request) => {
        seen.push(request);
        return answered();
      },
    });
    return { seen };
  }

  it('puts the current scenario traceparent in the request', async () => {
    const { seen } = capture();
    beginScenarioTrace(() => 'a'.repeat(32));
    const http = httpClientFor({ method: 'GET', path: '/x' }, presenting({}));

    await http.call();

    expect(seen[0]?.headers.traceparent).toMatch(/^00-a{32}-[0-9a-f]{16}-01$/);
  });

  it('sets no traceparent outside a scenario', async () => {
    const { seen } = capture();
    const http = httpClientFor({ method: 'GET', path: '/x' }, presenting({}));

    await http.call();

    expect(seen[0]?.headers.traceparent).toBeUndefined();
  });

  it('lets the actor header win over the injected one', async () => {
    const { seen } = capture();
    beginScenarioTrace(() => 'b'.repeat(32));
    const http = httpClientFor({ method: 'GET', path: '/x' }, presenting({ headers: { traceparent: 'imposé-par-le-corpus' } }));

    await http.call();

    expect(seen[0]?.headers.traceparent).toBe('imposé-par-le-corpus');
  });

  // The lib is the caller: the exchange it sends is the payload of the entry arrow.
  it('records the entry exchange (request + response) under the current trace', async () => {
    useHttp({ send: async () => ({ status: 200, headers: {}, body: { id: 7 } }) });
    beginScenarioTrace(() => 'c'.repeat(32));
    const http = httpClientFor({ method: 'POST', path: '/v1/order/:id/share' }, presenting({}));

    await http.call({ params: { id: '9' }, body: { to: 'x' } });

    expect(executionLog.snapshotRequests()).toEqual([
      {
        traceId: 'c'.repeat(32),
        exchange: {
          method: 'POST',
          path: '/v1/order/9/share',
          request: '{"to":"x"}',
          response: '{"status":200,"headers":{},"body":{"id":7}}',
        },
      },
    ]);
  });

  it('records no exchange outside a scenario', async () => {
    useHttp({ send: async () => answered() });
    const http = httpClientFor({ method: 'GET', path: '/x' }, presenting({}));

    await http.call();

    expect(executionLog.snapshotRequests()).toEqual([]);
  });
});

describe('httpClientFor — the headers and query of a call', () => {
  function capture(): HttpRequest[] {
    const seen: HttpRequest[] = [];
    useHttp({
      send: async (request) => {
        seen.push(request);
        return answered();
      },
    });
    return seen;
  }

  it('sends the call headers along with the actor ones', async () => {
    const seen = capture();
    const http = httpClientFor({ method: 'POST', path: '/orders' }, presenting({ headers: { Authorization: 'Bearer t' } }));

    await http.call({ body: {}, headers: { 'Idempotency-Key': 'k-1' } });

    expect(seen[0]?.headers).toMatchObject({ Authorization: 'Bearer t', 'Idempotency-Key': 'k-1' });
  });

  // The report files the call under the actor: a call that swapped its token would make the rights matrix lie.
  it('refuses a call replacing a header the actor authenticates with, whatever its case', async () => {
    const seen = capture();
    const http = httpClientFor({ method: 'GET', path: '/orders' }, presenting({ headers: { Authorization: 'Bearer t' } }));

    await expect(http.call({ headers: { authorization: 'Bearer expired' } })).rejects.toThrow(
      /authorization.*authenticate.*Actors\.Anonymous/s,
    );
    expect(seen).toEqual([]);
  });

  it('merges the actor query with the call query instead of losing the actor one', async () => {
    const seen = capture();
    const http = httpClientFor({ method: 'GET', path: '/orders' }, presenting({ query: '?api_key=x' }));

    await http.call({ query: '?page=2' });

    expect(seen[0]?.query).toBe('?api_key=x&page=2');
  });

  it('accepts a call query written without a question mark', async () => {
    const seen = capture();

    await httpClientFor({ method: 'GET', path: '/orders' }, presenting({})).call({ query: 'page=2&size=10' });

    expect(seen[0]?.query).toBe('?page=2&size=10');
  });

  it('refuses a call replacing a query parameter the actor authenticates with', async () => {
    const seen = capture();
    const http = httpClientFor({ method: 'GET', path: '/orders' }, presenting({ query: '?api_key=x' }));

    await expect(http.call({ query: '?api_key=y' })).rejects.toThrow(/api_key.*authenticate/s);
    expect(seen).toEqual([]);
  });
});

describe('httpClientFor — what the default transport returns', () => {
  afterEach(() => vi.unstubAllGlobals());

  function answering(response: () => Response) {
    const sent: Array<{ url: string; init: RequestInit }> = [];
    vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
      sent.push({ url, init });
      return response();
    });
    useHttp({ baseUrl: 'http://sut' });
    return sent;
  }

  const call = (request: Parameters<ReturnType<typeof httpClientFor>['call']>[0] = {}) =>
    httpClientFor({ method: 'POST', path: '/orders' }, presenting({})).call(request);

  it('returns the status, lowercase headers and the parsed JSON body', async () => {
    answering(() => new Response('{"id":"o-1"}', { status: 201, headers: { 'Content-Type': 'application/json', Location: '/orders/o-1' } }));

    const response = await call({ body: {} });

    expect(response.status).toBe(201);
    expect(response.headers.location).toBe('/orders/o-1');
    expect(response.body).toEqual({ id: 'o-1' });
  });

  it('returns every cookie set by the response, as a list', async () => {
    const headers = new Headers();
    headers.append('Set-Cookie', 'session=abc; Path=/; Expires=Wed, 21 Oct 2026 07:28:00 GMT');
    headers.append('Set-Cookie', 'theme=dark');
    answering(() => new Response(null, { status: 204, headers }));

    const response = await call();

    expect(response.headers['set-cookie']).toEqual(['session=abc; Path=/; Expires=Wed, 21 Oct 2026 07:28:00 GMT', 'theme=dark']);
  });

  it('reads a text body, a CSV for instance, as text', async () => {
    answering(() => new Response('sku;qty\nA;2\n', { headers: { 'Content-Type': 'text/csv; charset=utf-8' } }));

    expect((await call()).body).toBe('sku;qty\nA;2\n');
  });

  it('reads a body of another type, a PDF for instance, as intact bytes', async () => {
    answering(() => new Response(new Uint8Array([0x25, 0x50, 0x44, 0x46, 0xff]), { headers: { 'Content-Type': 'application/pdf' } }));

    const body = (await call()).body;

    expect(body).toBeInstanceOf(Uint8Array);
    expect([...(body as Uint8Array)]).toEqual([0x25, 0x50, 0x44, 0x46, 0xff]);
  });

  it('returns an empty body as absent', async () => {
    answering(() => new Response(null, { status: 204, headers: { 'Content-Type': 'application/json' } }));

    expect((await call()).body).toBeUndefined();
  });

  it('reads a body without a declared type as JSON when it is JSON, as text otherwise', async () => {
    answering(() => new Response(new TextEncoder().encode('{"id":"o-1"}')));
    expect((await call()).body).toEqual({ id: 'o-1' });

    answering(() => new Response(new TextEncoder().encode('accepted')));
    expect((await call()).body).toBe('accepted');
  });

  // An undefined body would fail far from here, or not at all: the service's defect must show.
  it('fails the call when a body declared JSON is not, naming the route and the start of the body', async () => {
    answering(() => new Response('<html>Bad gateway</html>', { status: 502, headers: { 'Content-Type': 'application/json' } }));

    await expect(call()).rejects.toThrow(/POST \/orders.*application\/json.*not JSON.*<html>Bad gateway/s);
  });

  it('never quotes a broken body that opens like JSON, which may hold a secret', async () => {
    answering(() => new Response('{"password":hunter2}', { status: 200, headers: { 'Content-Type': 'application/json' } }));

    await expect(call()).rejects.toThrow(expect.objectContaining({ message: expect.not.stringContaining('hunter2') }));
  });
});

describe('httpClientFor — the bodies the default transport sends', () => {
  afterEach(() => vi.unstubAllGlobals());

  function sending() {
    const sent: RequestInit[] = [];
    vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => {
      sent.push(init);
      return new Response(null, { status: 204 });
    });
    useHttp({ baseUrl: 'http://sut' });
    return sent;
  }

  const contentTypeOf = (init: RequestInit | undefined) =>
    Object.entries((init?.headers ?? {}) as Record<string, string>).find(([name]) => name.toLowerCase() === 'content-type')?.[1];

  it('declares JSON for an object body, and only for it', async () => {
    const sent = sending();
    const http = httpClientFor({ method: 'POST', path: '/orders' }, presenting({}));

    await http.call({ body: { sku: 'A' } });
    await http.call();

    expect(contentTypeOf(sent[0])).toBe('application/json');
    expect(contentTypeOf(sent[1])).toBeUndefined();
  });

  // fetch writes the multipart boundary itself: a Content-Type set beforehand would lack it.
  it('sends a FormData as is, without setting a Content-Type', async () => {
    const sent = sending();
    const form = new FormData();
    form.append('file', new Blob(['sku;qty']), 'stock.csv');

    await httpClientFor({ method: 'POST', path: '/imports' }, presenting({})).call({ body: form });

    expect(sent[0]?.body).toBe(form);
    expect(contentTypeOf(sent[0])).toBeUndefined();
  });

  it('sends a URLSearchParams form and bytes as is', async () => {
    const sent = sending();
    const form = new URLSearchParams({ grant_type: 'client_credentials' });
    const bytes = new Uint8Array([0x00, 0xff]);
    const http = httpClientFor({ method: 'POST', path: '/token' }, presenting({}));

    await http.call({ body: form });
    await http.call({ body: bytes, headers: { 'Content-Type': 'application/octet-stream' } });

    expect(sent[0]?.body).toBe(form);
    expect(sent[1]?.body).toBe(bytes);
    expect(contentTypeOf(sent[1])).toBe('application/octet-stream');
  });

  it('sends a string as is when the call states its Content-Type', async () => {
    const sent = sending();

    await httpClientFor({ method: 'POST', path: '/imports' }, presenting({})).call({ body: 'sku;qty\nA;2', headers: { 'Content-Type': 'text/csv' } });

    expect(sent[0]?.body).toBe('sku;qty\nA;2');
    expect(contentTypeOf(sent[0])).toBe('text/csv');
  });
});

describe('httpClientFor — the exchange recorded for the report', () => {
  it('describes a binary body by its size and type, never by its bytes', async () => {
    useHttp({
      send: async () => ({ status: 200, headers: { 'content-type': 'application/pdf' }, body: new Uint8Array(12403) }),
    });
    beginScenarioTrace(() => 'd'.repeat(32));

    await httpClientFor({ method: 'GET', path: '/invoices/:id' }, presenting({})).call({ params: { id: '1' } });

    const [recorded] = executionLog.snapshotRequests();
    expect(JSON.parse(recorded?.exchange.response ?? '{}').body).toBe('12403 bytes, application/pdf');
  });
});
