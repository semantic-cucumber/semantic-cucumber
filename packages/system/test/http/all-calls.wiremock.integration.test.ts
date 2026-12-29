import { afterEach, describe, expect, it } from 'vitest';
import { forgetDrivers, useDrivers } from '../../src/drivers/driver-registry';
import { Drivers } from '../../src/drivers/drivers';
import { forgetCaches } from '../../src/http/caches';
import { forgetStubbedQueries } from '../../src/http/stubbed-queries';
import { ALL_CASES, shopApi } from './all-calls.cases';

// A running WireMock, named by WIREMOCK_URL, as `stub-match.wiremock.integration.test.ts` needs one.
const wiremock = process.env['WIREMOCK_URL'];

describe.skipIf(wiremock === undefined)('every call of an operation, on a real WireMock', () => {
  afterEach(async () => {
    await forgetCaches();
    forgetDrivers();
    forgetStubbedQueries();
  });

  for (const { why, given, sent, read, all } of ALL_CASES) {
    it(why, async () => {
      await forgetCaches();
      useDrivers({ http: Drivers.wiremock(wiremock!) });
      const shop = shopApi();
      await given(shop);

      for (const { method, body } of sent) await fetch(`${wiremock}/api/orders/42`, { method, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });

      expect((await read(shop)).map((call) => call.bodyText)).toEqual(all);
    });
  }
});
