import { afterEach, describe, expect, it } from 'vitest';
import { forgetDrivers, useDrivers } from '../../src/drivers/driver-registry';
import { Drivers } from '../../src/drivers/drivers';
import { forgetCaches } from '../../src/http/caches';
import { forgetStubbedQueries } from '../../src/http/stubbed-queries';
import { BODY_CASES, ordersApi } from './after-write-body.cases';

// A running WireMock, named by WIREMOCK_URL, as `stub-match.wiremock.integration.test.ts` needs one.
const wiremock = process.env['WIREMOCK_URL'];

describe.skipIf(wiremock === undefined)('which write the answer after it follows, on a real WireMock', () => {
  afterEach(async () => {
    await forgetCaches();
    forgetDrivers();
    forgetStubbedQueries();
  });

  for (const { why, given, written, read } of BODY_CASES) {
    it(why, async () => {
      await forgetCaches();
      useDrivers({ http: Drivers.wiremock(wiremock!) });
      await given(ordersApi());

      await fetch(`${wiremock}/api/orders/42`, { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify(written) });

      expect(await (await fetch(`${wiremock}/api/orders/42`)).json()).toEqual({ status: read });
    });
  }
});
