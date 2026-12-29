import { afterEach, describe, expect, it } from 'vitest';
import { forgetDrivers, useDrivers } from '../../src/drivers/driver-registry';
import { Drivers } from '../../src/drivers/drivers';
import { forgetCaches } from '../../src/http/caches';
import { forgetStubbedQueries } from '../../src/http/stubbed-queries';
import { hiddenOrdersApi, PARAMS_CASES } from './after-write-params.cases';

// A running WireMock, named by WIREMOCK_URL, as `stub-match.wiremock.integration.test.ts` needs one.
const wiremock = process.env['WIREMOCK_URL'];

describe.skipIf(wiremock === undefined)('which order the answer after a write waits for, on a real WireMock', () => {
  afterEach(async () => {
    await forgetCaches();
    forgetDrivers();
    forgetStubbedQueries();
  });

  for (const { why, given, hidden, answered, read } of PARAMS_CASES) {
    it(why, async () => {
      await forgetCaches();
      const driver = Drivers.wiremock(wiremock!);
      useDrivers({ http: driver });
      await given(hiddenOrdersApi());

      const written = await fetch(`${wiremock}/api/shops/${hidden.shopId ?? '1'}/orders/${hidden.orderId}/hide`, { method: 'POST', body: JSON.stringify(hidden.body ?? {}) });

      expect(written.status).toBe(answered);
      expect(await (await fetch(`${wiremock}/api/orders/7`)).json()).toEqual({ status: read });
    });
  }

  it('reads among the calls of the write the one that brought in the answer', async () => {
    await forgetCaches();
    const driver = Drivers.wiremock(wiremock!);
    useDrivers({ http: driver });
    const shop = hiddenOrdersApi();
    await shop.hideOrder.succeedsWith(200);
    await shop.readOrder.after(shop.hideOrder.whenParams({ orderId: '7' })).succeedsWith(200, { status: 'hidden' });

    for (const orderId of ['7', '8']) await fetch(`${wiremock}/api/shops/1/orders/${orderId}/hide`, { method: 'POST' });

    expect(await (await fetch(`${wiremock}/api/orders/7`)).json()).toEqual({ status: 'hidden' });
    expect((await shop.hideOrder.all()).map((call) => call.url)).toEqual(['/api/shops/1/orders/7/hide', '/api/shops/1/orders/8/hide']);
  });
});
