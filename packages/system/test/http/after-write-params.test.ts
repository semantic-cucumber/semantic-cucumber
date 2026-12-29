import { afterEach, describe, expect, it } from 'vitest';
import { BrowserApiDriver, type BrowserNetwork, type InterceptedRequest, type InterceptedResponse } from '../../src/browser/browser-api.driver';
import { forgetDrivers, useDrivers } from '../../src/drivers/driver-registry';
import { forgetCaches } from '../../src/http/caches';
import { forgetStubbedQueries } from '../../src/http/stubbed-queries';
import { hiddenOrdersApi, PARAMS_CASES } from './after-write-params.cases';

afterEach(async () => {
  await forgetCaches();
  forgetDrivers();
  forgetStubbedQueries();
});

describe('which order the answer after a write waits for, in the browser', () => {
  for (const { why, given, hidden, answered, read } of PARAMS_CASES) {
    it(why, async () => {
      let handler: ((request: InterceptedRequest) => InterceptedResponse | null) | undefined;
      const network: BrowserNetwork = {
        async route(handle) {
          handler = handle;
        },
        routeWebSocket: () => ({ send: async () => {}, onMessage: () => {} }),
      };
      const driver = BrowserApiDriver.of(network);
      useDrivers({ http: driver });
      const send = (method: string, path: string, body = '') => handler!({ method, url: `http://localhost:4300${path}`, headers: {}, body });
      await given(hiddenOrdersApi());

      const written = send('POST', `/api/shops/${hidden.shopId ?? '1'}/orders/${hidden.orderId}/hide`, JSON.stringify(hidden.body ?? {}));

      expect(written?.status).toBe(answered);
      expect(JSON.parse(String(send('GET', '/api/orders/7')?.body))).toEqual({ status: read });
    });
  }
});
