import { afterEach, describe, expect, it } from 'vitest';
import { forgetDrivers, useDrivers } from '../../src/drivers/driver-registry';
import { Drivers } from '../../src/drivers/drivers';
import { forgetCaches } from '../../src/http/caches';
import { forgetStubbedQueries } from '../../src/http/stubbed-queries';
import { ORDER_CASES, shopApi } from './mock-order.cases';

// A running WireMock, named by WIREMOCK_URL, as `stub-match.wiremock.integration.test.ts` needs one.
const wiremock = process.env['WIREMOCK_URL'];

describe.skipIf(wiremock === undefined)('which mock a real WireMock answers with', () => {
  afterEach(async () => {
    await forgetCaches();
    forgetDrivers();
    forgetStubbedQueries();
  });

  for (const { why, given, writes = [], read = '42', answer } of ORDER_CASES) {
    it(why, async () => {
      await forgetCaches();
      useDrivers({ http: Drivers.wiremock(wiremock!) });
      await given(shopApi());

      for (const write of writes) await fetch(`${wiremock}/api/orders/42/${write}`, { method: 'POST' });
      const served = await fetch(`${wiremock}/api/orders/${read}`);
      const text = await served.text();

      expect({ status: served.status, ...(text ? { body: JSON.parse(text) } : {}) }).toEqual(answer);
    });
  }
});
