import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { Adapters } from '@semantic-cucumber/system/adapters';
import { forgetHttp, httpClientFor, useHttp } from '../../../src/runtime/systems/http-client';

const server = createServer((request, response) => {
  if (request.url === '/login') {
    response.writeHead(200, { 'content-type': 'text/plain' }).end(`sign in, reached by ${request.method}`);
    return;
  }
  response.writeHead(302, { location: '/login', 'set-cookie': 'session=1' }).end();
});

let baseUrl = '';

beforeAll(async () => {
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => new Promise((resolve) => server.close(resolve)));
afterEach(() => forgetHttp());

const anonymous = async () => ({ authenticated: false as const, credentials: {} });
const callingOrders = () => httpClientFor({ method: 'POST', path: '/orders' }, anonymous);

describe('a route that answers by a redirect', () => {
  it('is read as the redirect, its location and cookie kept', async () => {
    useHttp({ baseUrl });

    const response = await callingOrders().call();

    expect(response.status).toBe(302);
    expect(response.headers).toMatchObject({ location: '/login', 'set-cookie': ['session=1'] });
  });

  it('is followed by the call that asks for it', async () => {
    useHttp({ baseUrl });

    const response = await callingOrders().call({ followRedirects: true });

    expect({ status: response.status, body: response.body }).toEqual({ status: 200, body: 'sign in, reached by GET' });
  });

  it('tells a transport of the project whether to follow it', async () => {
    const sent: Adapters.OutgoingHttpRequest[] = [];
    useHttp({
      send: async (request) => {
        sent.push(request);
        return { status: 200, headers: {}, body: undefined };
      },
    });

    await callingOrders().call({ followRedirects: true });
    await callingOrders().call();

    expect(sent.map((request) => request.followRedirects)).toEqual([true, undefined]);
  });
});
