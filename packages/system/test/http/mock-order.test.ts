import { afterEach, describe, expect, it } from 'vitest';
import { BrowserApiDriver, type BrowserNetwork, type InterceptedRequest, type InterceptedResponse } from '../../src/browser/browser-api.driver';
import { forgetDrivers, useDrivers } from '../../src/drivers/driver-registry';
import { forgetCaches } from '../../src/http/caches';
import { forgetStubbedQueries } from '../../src/http/stubbed-queries';
import { ORDER_CASES, shopApi } from './mock-order.cases';

afterEach(() => {
  forgetCaches();
  forgetDrivers();
  forgetStubbedQueries();
});

describe('which mock the browser interception answers with', () => {
  for (const { why, given, writes = [], read = '42', answer } of ORDER_CASES) {
    it(why, async () => {
      let handler: ((request: InterceptedRequest) => InterceptedResponse | null) | undefined;
      const network: BrowserNetwork = {
        async route(handle) {
          handler = handle;
        },
        routeWebSocket: () => ({ send: async () => {}, onMessage: () => {} }),
      };
      useDrivers({ http: BrowserApiDriver.of(network) });
      const send = (method: string, path: string) => handler!({ method, url: `http://localhost:4300${path}`, headers: {}, body: '' });
      await given(shopApi());

      for (const write of writes) send('POST', `/api/orders/42/${write}`);
      const served = send('GET', `/api/orders/${read}`);

      expect({ status: served?.status, ...(served?.body ? { body: JSON.parse(String(served.body)) } : {}) }).toEqual(answer);
    });
  }
});
