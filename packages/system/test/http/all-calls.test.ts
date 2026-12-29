import { afterEach, describe, expect, it } from 'vitest';
import { BrowserApiDriver, type BrowserNetwork, type InterceptedRequest, type InterceptedResponse } from '../../src/browser/browser-api.driver';
import { forgetDrivers, useDrivers } from '../../src/drivers/driver-registry';
import { forgetCaches } from '../../src/http/caches';
import { forgetStubbedQueries } from '../../src/http/stubbed-queries';
import { ALL_CASES, shopApi } from './all-calls.cases';

afterEach(async () => {
  await forgetCaches();
  forgetDrivers();
  forgetStubbedQueries();
});

describe('every call of an operation, in the browser', () => {
  for (const { why, given, sent, read, all } of ALL_CASES) {
    it(why, async () => {
      let handler: ((request: InterceptedRequest) => InterceptedResponse | null) | undefined;
      const network: BrowserNetwork = {
        async route(handle) {
          handler = handle;
        },
        routeWebSocket: () => ({ send: async () => {}, onMessage: () => {} }),
      };
      useDrivers({ http: BrowserApiDriver.of(network) });
      const shop = shopApi();
      await given(shop);

      for (const { method, body } of sent) handler!({ method, url: 'http://localhost:4300/api/orders/42', headers: {}, body: body === undefined ? '' : JSON.stringify(body) });

      expect((await read(shop)).map((call) => call.bodyText)).toEqual(all);
    });
  }
});
