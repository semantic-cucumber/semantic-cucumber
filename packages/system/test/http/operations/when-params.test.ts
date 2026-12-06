import { afterEach, describe, expect, it } from 'vitest';
import type { HttpClient } from '../../../src/http/http-client';
import { WiremockDriver } from '../../../src/http/wiremock.driver';
import { Operation } from '../../../src/http/operations/operation';
import { ExternalApiSystem } from '../../../src/http/operations/operation-composite';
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
  const client: HttpClient = {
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
  useDrivers({ http: new WiremockDriver(client) });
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

    await api.readOrder.whenParams({ orderId: '42' }).succeeds();

    expect(mapping('orders:readOrder-scenario-orderId=42')).toMatchObject({
      request: { urlPathPattern: '/orders/42' },
      response: { status: 200, jsonBody: { id: 'base', total: 0 } },
    });
  });

  it('answers a write for those params alone, which makes a scenario aiming at another resource meet no stub', async () => {
    const { api, mapping, mappings } = wiremock();

    await api.hideOrder.whenParams({ orderId: '42' }).succeeds();

    expect(mapping('orders:hideOrder-scenario-orderId=42')).toMatchObject({ request: { urlPathPattern: '/orders/42/hide' }, response: { status: 200 } });
    expect(mappings().map((placed) => placed.name)).toEqual(['orders:hideOrder-scenario-orderId=42']);
  });

  it('builds on the answer already placed for the same params, else the base', async () => {
    const { api, mapping } = wiremock();

    await api.readOrder.whenParams({ orderId: '42' }).succeeds({ id: '42', total: 30 });
    await api.readOrder.whenParams({ orderId: '42' }).merges({ total: 25 });
    await api.readOrder.whenParams({ orderId: '43' }).merges({ total: 25 });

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
    ['readOrder', 'succeeds', (api) => loose(api.readOrder.succeeds).call(api.readOrder, { orderId: '42' }, undefined)],
    ['readOrder', 'succeeds', (api) => loose(api.readOrder.succeeds).call(api.readOrder, { orderId: '42' }, { id: '42' })],
    ['hideOrder', 'merges', (api) => loose(api.hideOrder.merges).call(api.hideOrder, { orderId: '42' }, {})],
    ['readOrder', 'failsWith', (api) => loose(api.readOrder.failsWith).call(api.readOrder, { orderId: '42' }, 404)],
    ['readOrder', 'succeedsWithFile', (api) => loose(api.readOrder.succeedsWithFile).call(api.readOrder, { orderId: '42' }, 'order.json')],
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
    void (() => api.readOrder.succeeds({ orderId: '42' }, { id: '42', total: 1 }));
    // @ts-expect-error a body the response does not declare is no body either
    void (() => api.readOrder.succeeds({ orderId: '42' }));
    // @ts-expect-error an outage for some params is chained too
    void (() => api.readOrder.unavailable({ orderId: '42' }));
    // @ts-expect-error a name the route does not declare is no param
    void (() => api.readOrder.whenParams({ orderIdd: '42' }));
  });
});

describe('a read that follows a write, for some params', () => {
  it('names the answer after the write by the params of the read, as before', async () => {
    const { api, mapping } = wiremock();

    await api.readOrder.after(api.hideOrder).whenParams({ orderId: '42' }).succeeds({ id: '42', total: 0 });

    expect(mapping('orders:readOrder-scenario-orderId=42:after:orders:hideOrder-scenario')).toMatchObject({ response: { status: 200 } });
  });

  it('follows the write of some params, chosen by its own whenParams', async () => {
    const { api, mapping } = wiremock();

    await api.readOrder.after(api.hideOrder.whenParams({ orderId: '42' })).whenParams({ orderId: '42' }).unavailable();

    expect(mapping('orders:readOrder-scenario-orderId=42:after:orders:hideOrder-scenario-orderId=42')).toMatchObject({ response: { status: 503 } });
  });

  it('keeps the params of the read when a request body is chosen after them', async () => {
    const { api, mappings } = wiremock();

    await api.readOrder.after(api.hideOrder).whenParams({ orderId: '42' }).whenBody.contains({ channel: 'web' }).succeeds({ id: '42', total: 0 });

    expect(mappings().map((placed) => placed.request.urlPathPattern)).toEqual(['/orders/42']);
  });
});

describe('a stub for some params given what it cannot take', () => {
  const loose = (verb: (...given: never[]) => Promise<void>) => verb as unknown as (...given: unknown[]) => Promise<void>;

  it('refuses a second answer, the params being chosen already', () => {
    const { api, mappings } = wiremock();
    const filtered = api.readOrder.whenParams({ orderId: '42' });

    expect(() => loose(filtered.succeeds).call(filtered, { orderId: '42' }, { id: '42', total: 0 })).toThrow(
      'orders:readOrder.whenParams(…).succeeds() takes the answer alone: the params are chosen already.',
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

    expect(() => loose(filtered.succeeds).call(filtered, { orderId: '42' }, { id: '42', total: 0 })).toThrow(
      'orders:readOrder.whenParams(…).succeeds() takes the answer alone: the params are chosen already.',
    );
  });

  it('asks for a status when failsWith is given none', () => {
    const { api } = wiremock();

    expect(() => loose(api.readOrder.failsWith).call(api.readOrder)).toThrow('orders:readOrder.failsWith() takes the status to answer.');
  });
});
