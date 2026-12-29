import { afterEach, describe, expect, it } from 'vitest';
import { forgetDrivers, useDrivers } from '../../src/drivers/driver-registry';
import { Drivers } from '../../src/drivers/drivers';
import { everyMockedCall, useMountPoints } from '../../src/drivers/mounted-drivers';
import { forgetCaches } from '../../src/http/caches';
import { forgetStubbedQueries } from '../../src/http/stubbed-queries';
import { MOUNTED_CASES, MOUNT_POINTS, mountedApis } from './mounted-after.cases';

// A running WireMock, named by WIREMOCK_URL, as `stub-match.wiremock.integration.test.ts` needs one.
const wiremock = process.env['WIREMOCK_URL'];

describe.skipIf(wiremock === undefined)('after(write) under mount points, on a real WireMock', () => {
  afterEach(async () => {
    await forgetCaches();
    forgetDrivers();
    forgetStubbedQueries();
    useMountPoints({});
  });

  for (const { why, given, write, read } of MOUNTED_CASES) {
    it(why, async () => {
      await forgetCaches();
      useDrivers({ http: Drivers.wiremock(wiremock!) });
      useMountPoints(MOUNT_POINTS);
      await given(mountedApis());

      expect(await (await fetch(`${wiremock}${read}`)).json()).toEqual({ v: 'before' });
      await fetch(`${wiremock}${write}`, { method: 'POST' });
      expect(await (await fetch(`${wiremock}${read}`)).json()).toEqual({ v: 'after' });
    });
  }
  it('follows a write when a mount point names the shared mock server by its own URL', async () => {
    await forgetCaches();
    useDrivers({ http: Drivers.wiremock(wiremock!) });
    useMountPoints({ warehouse: `${wiremock}/warehouse` });
    const { shop, warehouse } = mountedApis();
    await warehouse.hideStock.succeedsWith(200);
    await shop.readOrder.succeedsWith(200, { v: 'before' });
    await shop.readOrder.after(warehouse.hideStock).succeedsWith(200, { v: 'after' });

    await fetch(`${wiremock}/warehouse/api/orders/42/hide`, { method: 'POST' });

    expect(await (await fetch(`${wiremock}/api/orders/42`)).json()).toEqual({ v: 'after' });
    expect((await everyMockedCall()).map((call) => call.method).sort()).toEqual(['GET', 'POST']);
  });
});
