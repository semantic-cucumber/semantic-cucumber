import { afterEach, describe, expect, it } from 'vitest';
import type { WiremockAdminClient } from '../../src/http/wiremock-admin-client';
import type { RecordedRequest } from '../../src/http/external-api.driver';
import { Operation, routeOf } from '../../src/http/operations/operation';
import { createOperations } from '../../src/http/operations/operation-composite';
import { WiremockDriver } from '../../src/http/wiremock.driver';
import { forgetDrivers, useDrivers } from '../../src/drivers/driver-registry';
import { ApiCalls } from '../../src/http/api-calls';
import { isCallOn } from '../../src/http/operations/recorded-calls';
import { recordedRequest } from '../../src/http/external-api.driver';

afterEach(() => forgetDrivers());

/** A mock server whose journal the test fills, newest first as WireMock answers. */
function mockServer() {
  const received: { url: string; method: string }[] = [];
  const client: WiremockAdminClient = {
    async getJson<T>(): Promise<T> {
      return { requests: [...received].reverse().map((request) => ({ request })) } as T;
    },
    async postJson<T>(): Promise<T> {
      return {} as T;
    },
    async putJson<T>(): Promise<T> {
      return undefined as T;
    },
    async deleteJson<T>(): Promise<T> {
      return undefined as T;
    },
    async putText(): Promise<void> {},
  };
  return { driver: WiremockDriver.of(client), receive: (method: string, url: string) => received.push({ method, url }) };
}

const call = (method: string, url: string): RecordedRequest => (recordedRequest({ method, url, bodyText: '' }));

describe('every call the mock server received, between two instants', () => {
  it('gives the calls received since the mark, whatever stub served them', async () => {
    const server = mockServer();
    useDrivers({ http: server.driver });
    server.receive('GET', '/setups/s1');
    const calls = new ApiCalls();

    const mark = await calls.mark();
    server.receive('POST', '/mails');
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect((await calls.since(mark)).map((request) => `${request.method} ${request.url}`)).toEqual(['POST /mails']);
  });

  it('gives no call in a suite without a mock server', async () => {
    const calls = new ApiCalls();

    expect(await calls.since(await calls.mark())).toEqual([]);
  });
});

describe('the route of a declared operation', () => {
  const declared = createOperations({ name: 'inventory' }, mockServer().driver, {
    reserve: Operation.command({ description: 'Reserve stock', match: { method: 'POST', path: '/orders/:orderId/reservation' } }),
  });

  it('is its method and its path pattern', () => {
    expect(routeOf(declared.reserve)).toEqual({ method: 'POST', path: '/orders/:orderId/reservation' });
  });

  it('is none for what is not an operation', () => {
    expect(routeOf({ name: 'db:orders' })).toBeUndefined();
  });
});

describe('the body that tells an operation from another on the same route (d20)', () => {
  const mails = createOperations({ name: 'mail:outbox' }, mockServer().driver, {
    orderConfirmed: Operation.command({ description: 'Send an order-confirmed mail', match: { method: 'POST', path: '/mail', body: { matches: [{ template: 'order-confirmed' }] } } }),
  });
  const sent = (template: string): RecordedRequest => recordedRequest({ method: 'POST', url: '/mail', bodyText: JSON.stringify({ template }) });

  it('is carried by a call of its template, not by another', () => {
    expect(mails.orderConfirmed.carriesItsBody(sent('order-confirmed'))).toBe(true);
    expect(mails.orderConfirmed.carriesItsBody(sent('password-reset'))).toBe(false);
  });
});

describe('a call read against a declared route', () => {
  const route = { method: 'POST', path: '/orders/:orderId/reservation' };

  it('is not on it when the path or the method differs', () => {
    expect(isCallOn(route, call('POST', '/setups/s1?x=1'))).toBe(false);
    expect(isCallOn(route, call('GET', '/orders/o1/reservation'))).toBe(false);
  });

  it('is on it whatever the origin, the parameters, the query and the case of the method', () => {
    expect(isCallOn(route, call('post', 'http://mock:8080/orders/o1/reservation?debug=1'))).toBe(true);
  });
});
