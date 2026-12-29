import { afterEach, describe, expect, it } from 'vitest';
import type { WiremockAdminClient } from '../../../src/http/wiremock-admin-client';
import { WiremockDriver } from '../../../src/http/wiremock.driver';
import { Operation } from '../../../src/http/operations/operation';
import { ExternalApiSystem } from '../../../src/http/operations/operation-composite';
import { outageChoice } from '../../../src/http/operations/stubs';
import { forgetDrivers, useDrivers } from '../../../src/drivers/driver-registry';
import { forgetStubbedQueries, outageStubs, stubbedCommands, stubbedQueries } from '../../../src/http/stubbed-queries';

const readOrder = Operation.query({
  description: 'Read an order',
  match: { method: 'GET', path: '/orders/:orderId' },
  response: { id: 'base', total: 0 } as { id: string; total: number },
});
const hideOrder = Operation.command({ description: 'Hide an order', match: { method: 'POST', path: '/orders/:orderId/hide' } });

interface Mapping {
  readonly name: string;
  readonly request: { readonly urlPathPattern?: string; readonly urlPath?: string };
  readonly response: { readonly status: number; readonly jsonBody?: unknown };
  readonly requiredScenarioState?: string;
}

function wiremock() {
  const byId = new Map<string, Mapping>();
  const client: WiremockAdminClient = {
    async getJson<T>(): Promise<T> {
      return { requests: [], mappings: [] } as T;
    },
    async postJson<T>(path: string, body: unknown): Promise<T> {
      if (path !== '/__admin/mappings') return undefined as T;
      const id = `id-${byId.size + 1}`;
      byId.set(id, body as Mapping);
      return { id } as T;
    },
    async putJson<T>(path: string, body: unknown): Promise<T> {
      byId.set(path.replace('/__admin/mappings/', ''), body as Mapping);
      return undefined as T;
    },
    async deleteJson<T>(path: string): Promise<T> {
      byId.delete(path.replace('/__admin/mappings/', ''));
      return undefined as T;
    },
    async putText(): Promise<void> {},
  };
  useDrivers({ http: WiremockDriver.of(client) });
  const api = ExternalApiSystem.create({ name: 'orders', operations: { readOrder, hideOrder } });
  const mapping = (name: string): Mapping | undefined => [...byId.values()].find((placed) => placed.name === name);
  return { api, mapping, mappings: () => [...byId.values()] };
}

afterEach(() => {
  forgetDrivers();
  forgetStubbedQueries();
});

describe('a stub that answers the requests of some params', () => {
  it('answers only the requests that carry them, with the base when no body is given', async () => {
    const { api, mapping } = wiremock();

    await api.readOrder.whenParams({ orderId: '42' }).succeedsWith(200);

    expect(mapping('orders:readOrder-scenario-orderId=42')).toMatchObject({
      request: { urlPathPattern: '/orders/42' },
      response: { status: 200, jsonBody: { id: 'base', total: 0 } },
    });
  });

  it('answers a write for those params alone, which makes a scenario aiming at another resource meet no stub', async () => {
    const { api, mapping, mappings } = wiremock();

    await api.hideOrder.whenParams({ orderId: '42' }).succeedsWith(200);

    expect(mapping('orders:hideOrder-scenario-orderId=42')).toMatchObject({ request: { urlPathPattern: '/orders/42/hide' }, response: { status: 200 } });
    expect(mappings().map((placed) => placed.name)).toEqual(['orders:hideOrder-scenario-orderId=42']);
  });

  it('builds on the answer already placed for the same params, else the base', async () => {
    const { api, mapping } = wiremock();

    await api.readOrder.whenParams({ orderId: '42' }).succeedsWith(200, { id: '42', total: 30 });
    await api.readOrder.whenParams({ orderId: '42' }).merges(200, { total: 25 });
    await api.readOrder.whenParams({ orderId: '43' }).merges(200, { total: 25 });

    expect(mapping('orders:readOrder-scenario-orderId=42')?.response.jsonBody).toEqual({ id: '42', total: 25 });
    expect(mapping('orders:readOrder-scenario-orderId=43')?.response.jsonBody).toEqual({ id: 'base', total: 25 });
  });

  it('answers a refusal, a missing resource or an outage for those params, an outage noted as one', async () => {
    const { api, mapping } = wiremock();

    await api.readOrder.whenParams({ orderId: '1' }).failsWith(409, { error: 'locked' });
    await api.readOrder.whenParams({ orderId: '2' }).unknownResource();
    await api.readOrder.whenParams({ orderId: '3' }).unavailable();

    expect([1, 2, 3].map((id) => mapping(`orders:readOrder-scenario-orderId=${id}`)?.response.status)).toEqual([409, 404, 503]);
    expect(outageStubs().map((stub) => stub.operation.name)).toEqual(['orders:readOrder']);
  });

  it('notes the stub when a verb places it, never on the params alone', () => {
    const { api } = wiremock();

    api.hideOrder.whenParams({ orderId: '42' });

    expect([stubbedQueries().length, stubbedCommands().length]).toEqual([0, 0]);
  });

  it('refuses params that bind nothing, or a value left undefined, naming it', () => {
    const { api } = wiremock();

    expect(() => api.readOrder.whenParams({})).toThrow('orders:readOrder.whenParams({}) chooses no request: remove .whenParams().');
    expect(() => api.readOrder.whenParams({ orderId: undefined as unknown as string })).toThrow(
      'orders:readOrder.whenParams() gives orderId no value: a stub for undefined would answer every request.',
    );
  });
});

describe('the former form of a stub for some params', () => {
  type Stub = (api: ReturnType<typeof wiremock>['api']) => Promise<void>;
  const loose = (verb: (...given: never[]) => Promise<void>) => verb as unknown as (...given: unknown[]) => Promise<void>;
  const refusals: readonly [string, string, Stub][] = [
    ['readOrder', 'succeedsWith', (api) => loose(api.readOrder.succeedsWith).call(api.readOrder, 200, { orderId: '42' }, { id: '42' })],
    ['hideOrder', 'merges', (api) => loose(api.hideOrder.merges).call(api.hideOrder, 200, { orderId: '42' }, {})],
    ['readOrder', 'succeedsWithFile', (api) => loose(api.readOrder.succeedsWithFile).call(api.readOrder, 200, { orderId: '42' }, 'order.json')],
    ['readOrder', 'failsWith', (api) => loose(api.readOrder.failsWith).call(api.readOrder, { orderId: '42' }, 404)],
    ['readOrder', 'unavailable', (api) => loose(api.readOrder.unavailable).call(api.readOrder, { orderId: '42' })],
    ['readOrder', 'unknownResource', (api) => loose(api.readOrder.unknownResource).call(api.readOrder, undefined)],
  ];

  it.each(refusals)('is refused on %s.%s, the chained form given', (operation, verb, stub) => {
    const { api, mappings } = wiremock();

    expect(() => stub(api)).toThrow(`orders:${operation}.${verb}(where, …) is gone: write .whenParams(where).${verb}(…).`);
    expect(mappings()).toEqual([]);
  });

  it('no longer compiles', () => {
    const { api } = wiremock();
    // @ts-expect-error the params now choose the requests apart from the answer
    void (() => api.readOrder.succeedsWith(200, { orderId: '42' }, { id: '42', total: 1 }));
    // @ts-expect-error a body the response does not declare is no body either
    void (() => api.readOrder.succeedsWith(200, { orderId: '42' }));
    // @ts-expect-error the status comes first, never the params
    void (() => api.readOrder.succeedsWith({ orderId: '42' }, { id: '42', total: 1 }));
    // @ts-expect-error a body alone says no status
    void (() => api.readOrder.succeedsWith({ id: '42', total: 1 }));
    // @ts-expect-error a 204 carries no body
    void (() => api.readOrder.succeedsWith(204, { id: '42', total: 1 }));
    void (() => api.readOrder.succeedsWith(202, { ticket: 'T-1' }));
    // @ts-expect-error an outage for some params is chained too
    void (() => api.readOrder.unavailable({ orderId: '42' }));
    // @ts-expect-error a name the route does not declare is no param
    void (() => api.readOrder.whenParams({ orderIdd: '42' }));
  });
});

describe('a read that follows a write, for some params', () => {
  it('names the answer after the write by the params of the read, as before', async () => {
    const { api, mapping } = wiremock();

    await api.readOrder.after(api.hideOrder).whenParams({ orderId: '42' }).succeedsWith(200, { id: '42', total: 0 });

    expect(mapping('orders:readOrder-scenario-orderId=42:after:orders:hideOrder-scenario')).toMatchObject({ response: { status: 200 } });
  });

  it('follows the write of some params, chosen by its own whenParams', async () => {
    const { api, mapping } = wiremock();

    await api.readOrder.after(api.hideOrder.whenParams({ orderId: '42' })).whenParams({ orderId: '42' }).unavailable();

    expect(mapping('orders:readOrder-scenario-orderId=42:after:orders:hideOrder-scenario-orderId=42')).toMatchObject({ response: { status: 503 } });
  });

  it('keeps the params of the read when a request body is chosen after them', async () => {
    const { api, mappings } = wiremock();

    await api.readOrder.after(api.hideOrder).whenParams({ orderId: '42' }).whenBody.matches({ channel: 'web' }).succeedsWith(200, { id: '42', total: 0 });

    expect(mappings().map((placed) => placed.request.urlPathPattern)).toEqual(['/orders/42']);
  });
});

describe('a stub for some params given what it cannot take', () => {
  const loose = (verb: (...given: never[]) => Promise<void>) => verb as unknown as (...given: unknown[]) => Promise<void>;

  it('refuses a second answer, the params being chosen already', () => {
    const { api, mappings } = wiremock();
    const filtered = api.readOrder.whenParams({ orderId: '42' });

    expect(() => loose(filtered.succeedsWith).call(filtered, 200, { id: '42', total: 0 }, 'more')).toThrow(
      'orders:readOrder.whenParams(…).succeedsWith() takes the answer alone: the params are chosen already.',
    );
    expect(mappings()).toEqual([]);
  });

  it('tells a status written as text from a former form', () => {
    const { api } = wiremock();

    expect(() => loose(api.readOrder.failsWith).call(api.readOrder, '404')).toThrow('orders:readOrder.failsWith() takes its status as a number, not "404".');
  });

  it('tells a status written as text behind the params or a request body too', () => {
    const { api } = wiremock();
    const filtered = api.readOrder.whenParams({ orderId: '42' });
    const byBody = api.readOrder.whenBody.equals({ channel: 'web' });

    expect(() => loose(filtered.failsWith).call(filtered, '404')).toThrow('orders:readOrder.failsWith() takes its status as a number, not "404".');
    expect(() => loose(byBody.failsWith).call(byBody, '404')).toThrow('orders:readOrder.failsWith() takes its status as a number, not "404".');
  });

  it('refuses a second answer after the params of a read that follows a write, naming the form written', () => {
    const { api } = wiremock();
    const filtered = api.readOrder.after(api.hideOrder).whenParams({ orderId: '42' });

    expect(() => loose(filtered.succeedsWith).call(filtered, 200, { id: '42', total: 0 }, 'more')).toThrow(
      'orders:readOrder.whenParams(…).succeedsWith() takes the answer alone: the params are chosen already.',
    );
  });

  it('asks for a status when failsWith is given none', () => {
    const { api } = wiremock();

    expect(() => loose(api.readOrder.failsWith).call(api.readOrder)).toThrow('orders:readOrder.failsWith() takes the status to answer.');
  });
});

const pay = Operation.command({
  description: 'Pay an order',
  match: {
    method: 'POST',
    path: '/pay',
    headers: { authorization: 'Bearer secret' },
    body: { matches: [{ currency: 'EUR' }] },
  },
});
const searchInvoices = Operation.query({
  description: 'Search invoices',
  match: { method: 'POST', path: '/invoices/search', headers: { authorization: 'Bearer secret' }, body: { matches: [{ currency: 'EUR' }] } },
});

describe('a mock chosen by its request body, on an operation that declares headers and a body', () => {
  const payment = () => {
    const world = wiremock();
    const api = ExternalApiSystem.create({ name: 'payment', operations: { pay, searchInvoices } });
    const requiredOf = () =>
      world.mappings().map((placed) => {
        const { headers, bodyPatterns } = placed.request as { headers?: unknown; bodyPatterns?: unknown };
        return { headers, bodyPatterns };
      });
    return { api, requiredOf };
  };
  const declaredAndChosen = {
    headers: { authorization: { equalTo: 'Bearer secret' } },
    bodyPatterns: [{ matchesJsonPath: '$..[?(@["currency"] == "EUR")]' }, { matchesJsonPath: '$..[?(@["amount"] == 1)]' }],
  };

  it('still requires them when it succeeds', async () => {
    const { api, requiredOf } = payment();

    await api.pay.whenBody.matches({ amount: 1 }).succeedsWith(200);

    expect(requiredOf()).toEqual([declaredAndChosen]);
  });

  it('still requires them when it fails', async () => {
    const { api, requiredOf } = payment();

    await api.pay.whenBody.matches({ amount: 1 }).failsWith(402);

    expect(requiredOf()).toEqual([declaredAndChosen]);
  });

  it('still requires them of a read that follows a write', async () => {
    const { api, requiredOf } = payment();

    await api.searchInvoices.after(api.pay).whenBody.matches({ amount: 1 }).succeedsWith(200, { paid: true });

    expect(requiredOf()).toEqual([declaredAndChosen]);
  });

  it('does not take for its outage a call that lacks them', () => {
    const { serves } = outageChoice('payment:pay', pay.definition, { body: { matches: [{ amount: 1 }] } });
    const call = (authorization: string, currency: string) =>
      ({ method: 'POST', url: '/pay', headers: { authorization }, bodyText: JSON.stringify({ amount: 1, currency }) });

    expect(serves?.(call('Bearer secret', 'EUR'))).toBe(true);
    expect(serves?.(call('Bearer other', 'EUR'))).toBe(false);
    expect(serves?.(call('Bearer secret', 'USD'))).toBe(false);
  });
});

describe('the status of a success', () => {
  it('is the one written, for every verb that answers a success', async () => {
    const { api, mapping } = wiremock();

    await api.hideOrder.succeedsWith(202);
    await api.readOrder.succeedsWith(201, { id: '42', total: 1 });
    await api.readOrder.whenParams({ orderId: '7' }).succeedsWith(203);
    await api.readOrder.merges(201, { total: 2 });

    expect(mapping('orders:hideOrder-scenario')?.response.status).toBe(202);
    expect(mapping('orders:readOrder-scenario')?.response).toMatchObject({ status: 201, jsonBody: { id: '42', total: 2 } });
    expect(mapping('orders:readOrder-scenario-orderId=7')?.response.status).toBe(203);
  });

  it('serves no body with a 204, whatever the operation declares as its response', async () => {
    const { api, mapping } = wiremock();

    await api.readOrder.succeedsWith(204);

    expect(mapping('orders:readOrder-scenario')?.response).toMatchObject({ status: 204 });
    expect(mapping('orders:readOrder-scenario')?.response.jsonBody).toBeUndefined();
  });

  it('refuses a body on a status that carries none', () => {
    const { api, mappings } = wiremock();
    const loosely = api.readOrder.succeedsWith as unknown as (status: number, body: unknown) => Promise<void>;

    expect(() => loosely.call(api.readOrder, 204, { id: '42' })).toThrow('orders:readOrder cannot answer a body with a 204, which carries none.');
    expect(() => api.readOrder.merges(204, { total: 1 })).toThrow('cannot answer a body with a 204');
    expect(mappings()).toEqual([]);
  });

  it('refuses a status that is no success, and a success given to failsWith', () => {
    const { api, mappings } = wiremock();
    const bodyFirst = api.readOrder.succeedsWith as unknown as (body: unknown) => Promise<void>;

    expect(() => api.readOrder.succeedsWith(404)).toThrow('orders:readOrder.succeedsWith(404) is no success: write failsWith(404, …).');
    expect(() => bodyFirst.call(api.readOrder, { id: '42' })).toThrow('orders:readOrder.succeedsWith() takes the status to answer first, as a number');
    expect(() => api.readOrder.failsWith(201)).toThrow('orders:readOrder.failsWith(201) is a success: write succeedsWith(201, …).');
    expect(mappings()).toEqual([]);
  });
});

describe('the status of a success behind a chain', () => {
  const file = { contentType: 'application/json' };

  it('is served after a write, for a body, a rule, a touch and a file', async () => {
    const { api, mapping } = wiremock();
    const after = (orderId: string) => api.readOrder.after(api.hideOrder).whenParams({ orderId });
    const followed = (orderId: string) => mapping(`orders:readOrder-scenario-orderId=${orderId}:after:orders:hideOrder-scenario`)?.response;

    await after('1').succeedsWith(201, { id: '1', total: 1 });
    await after('2').succeedsWith(204);
    await api.readOrder.whenParams({ orderId: '3' }).succeedsWith(200);
    await after('3').merges(203, { total: 9 });
    await after('4').succeedsWithFile(206, 'package.json', file);

    expect(followed('1')).toMatchObject({ status: 201 });
    expect(followed('2')).toMatchObject({ status: 204 });
    expect(followed('2')?.jsonBody).toBeUndefined();
    expect(followed('3')).toMatchObject({ status: 203, jsonBody: { id: 'base', total: 9 } });
    expect(followed('4')).toMatchObject({ status: 206 });
  });

  it('is served behind a request body and the params', async () => {
    const { api, mappings } = wiremock();

    await api.readOrder.whenBody.equals({ n: 1 }).succeedsWith(201);
    await api.readOrder.whenBody.equals({ n: 2 }).succeedsWith(205);
    await api.readOrder.whenBody.equals({ n: 3 }).succeedsWithFile(203, 'package.json', file);
    await api.readOrder.whenParams({ orderId: '4' }).succeedsWithFile(299, 'package.json', file);

    expect(mappings().map((placed) => placed.response.status)).toEqual([201, 205, 203, 299]);
    expect(mappings()[1]?.response.jsonBody).toBeUndefined();
  });

  it('refuses a body or a file on a status that carries none, whatever the chain', async () => {
    const { api, mappings } = wiremock();
    const refused: readonly (() => unknown)[] = [
      () => api.readOrder.succeedsWithFile(204, 'package.json', file),
      () => api.readOrder.whenParams({ orderId: '1' }).succeedsWithFile(205, 'package.json', file),
      () => api.readOrder.whenBody.equals({ n: 1 }).merges(204, { total: 1 }),
      () => api.readOrder.after(api.hideOrder).merges(204, { total: 1 }),
      () => api.readOrder.after(api.hideOrder).succeedsWithFile(204, 'package.json', file),
    ];

    for (const stub of refused) await expect(Promise.resolve().then(stub)).rejects.toThrow('which carries none');
    expect(() => api.readOrder.succeedsWith(300)).toThrow('is no success');
    expect(mappings()).toEqual([]);
  });

  it('says a status that is no integer for what it is, on both sides', () => {
    const { api } = wiremock();

    expect(() => api.readOrder.succeedsWith(200.5)).toThrow('orders:readOrder.succeedsWith() takes an integer status, not 200.5.');
    expect(() => api.readOrder.failsWith(Number.NaN)).toThrow('orders:readOrder.failsWith() takes an integer status, not NaN.');
  });
});
