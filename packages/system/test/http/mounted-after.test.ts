import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { BrowserApiDriver, type BrowserNetwork, type InterceptedRequest, type InterceptedResponse } from '../../src/browser/browser-api.driver';
import { forgetDrivers, useDrivers } from '../../src/drivers/driver-registry';
import { Drivers } from '../../src/drivers/drivers';
import { useMountPoints } from '../../src/drivers/mounted-drivers';
import { forgetCaches } from '../../src/http/caches';
import { forgetStubbedQueries } from '../../src/http/stubbed-queries';
import { MOUNTED_CASES, MOUNT_POINTS, mountedApis } from './mounted-after.cases';

let handler: ((request: InterceptedRequest) => InterceptedResponse | null) | undefined;

const send = (method: string, path: string) => handler!({ method, url: `http://localhost:4300${path}`, headers: {}, body: '' });

beforeEach(() => {
  const network: BrowserNetwork = {
    async route(handle) {
      handler = handle;
    },
    routeWebSocket: () => ({ send: async () => {}, onMessage: () => {} }),
  };
  useDrivers({ http: BrowserApiDriver.of(network) });
  useMountPoints(MOUNT_POINTS);
});

afterEach(async () => {
  await forgetCaches();
  forgetDrivers();
  forgetStubbedQueries();
  useMountPoints({});
});

describe('after(write) under mount points, in the browser', () => {
  for (const { why, given, write, read } of MOUNTED_CASES) {
    it(why, async () => {
      await given(mountedApis());

      expect(JSON.parse(String(send('GET', read)?.body))).toEqual({ v: 'before' });
      send('POST', write);
      expect(JSON.parse(String(send('GET', read)?.body))).toEqual({ v: 'after' });
    });
  }

  it('gives the rule the write as the API declares its route', async () => {
    const { shop } = mountedApis();
    await shop.hideOrder.succeedsWith(200);
    await shop.readOrder.succeedsWith(200, {});
    await shop.readOrder.after(shop.hideOrder).succeedsWith(200, (_served, write) => ({ url: write.url }));

    send('POST', '/shop/api/orders/42/hide');

    expect(JSON.parse(String(send('GET', '/shop/api/orders/42')?.body))).toEqual({ url: 'http://localhost:4300/api/orders/42/hide' });
  });

  it('follows a write when a mount point names the shared mock server by its own URL', async () => {
    const mappings: { readonly newScenarioState?: string; readonly request: { readonly urlPathPattern?: string; readonly urlPath?: string } }[] = [];
    const mockServer = createServer((request, response) => {
      let body = '';
      request.on('data', (chunk) => (body += chunk));
      request.on('end', () => {
        if (request.method === 'POST' && request.url === '/__admin/mappings') mappings.push(JSON.parse(body));
        response.end('{}');
      });
    });
    await new Promise<void>((listening) => mockServer.listen(0, listening));
    mockServer.unref();
    const url = `http://localhost:${(mockServer.address() as AddressInfo).port}`;
    useDrivers({ http: Drivers.wiremock(url.replace('localhost', 'LOCALHOST')) });
    useMountPoints({ warehouse: `${url}/warehouse` });
    const { shop, warehouse } = mountedApis();

    await warehouse.hideStock.succeedsWith(200);
    await shop.readOrder.after(warehouse.hideStock).succeedsWith(200, {});

    expect(mappings.filter((mapping) => mapping.newScenarioState === 'after')).toHaveLength(1);
  });

  it('refuses a write mocked on another mock server than the read, which would never follow it', async () => {
    const otherServer = createServer((_request, response) => response.end('{}'));
    await new Promise<void>((listening) => otherServer.listen(0, listening));
    otherServer.unref();
    useMountPoints({ warehouse: `http://localhost:${(otherServer.address() as AddressInfo).port}` });
    const { shop, warehouse } = mountedApis();

    await expect(shop.readOrder.after(warehouse.hideStock).succeedsWith(200, {})).rejects.toThrow(
      'shop:readOrder cannot follow warehouse:hideStock: the two are mocked on two mock servers, and neither sees the calls of the other. Mount both APIs on one server, or give after() a write of the same server.',
    );
  });
});
