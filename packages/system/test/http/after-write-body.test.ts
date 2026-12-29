import { afterEach, describe, expect, it } from 'vitest';
import { BrowserApiDriver, type BrowserNetwork, type InterceptedRequest, type InterceptedResponse } from '../../src/browser/browser-api.driver';
import { forgetDrivers, useDrivers } from '../../src/drivers/driver-registry';
import { forgetCaches } from '../../src/http/caches';
import { forgetStubbedQueries } from '../../src/http/stubbed-queries';
import { BODY_CASES, ordersApi } from './after-write-body.cases';

afterEach(async () => {
  await forgetCaches();
  forgetDrivers();
  forgetStubbedQueries();
});

describe('which write the answer after it follows, in the browser', () => {
  for (const { why, given, written, read } of BODY_CASES) {
    it(why, async () => {
      let handler: ((request: InterceptedRequest) => InterceptedResponse | null) | undefined;
      const network: BrowserNetwork = {
        async route(handle) {
          handler = handle;
        },
        routeWebSocket: () => ({ send: async () => {}, onMessage: () => {} }),
      };
      useDrivers({ http: BrowserApiDriver.of(network) });
      const send = (method: string, body: string) => handler!({ method, url: 'http://localhost:4300/api/orders/42', headers: {}, body });
      await given(ordersApi());

      send('PATCH', JSON.stringify(written));

      expect(JSON.parse(String(send('GET', '')?.body))).toEqual({ status: read });
    });
  }
});
