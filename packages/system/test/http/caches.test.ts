import { describe, expect, it } from 'vitest';
import { forgetCaches } from '../../src/http/caches';
import type { WiremockAdminClient } from '../../src/http/wiremock-admin-client';
import { WiremockDriver } from '../../src/http/wiremock.driver';

function fakeWiremock() {
  const posted: string[] = [];
  const updated: string[] = [];
  const deleted: string[] = [];

  const client: WiremockAdminClient = {
    async getJson<T>(): Promise<T> {
      return { mappings: [] } as T;
    },
    async postJson<T>(path: string): Promise<T> {
      posted.push(path);
      return { id: `posé-${posted.length}` } as T;
    },
    async putJson<T>(path: string): Promise<T> {
      updated.push(path);
      return undefined as T;
    },
    async deleteJson<T>(path: string): Promise<T> {
      deleted.push(path);
      return undefined as T;
    },
    async putText(): Promise<void> {},
  };

  return { driver: WiremockDriver.of(client), posted, updated, deleted };
}

const stub = {
  name: 'orders:readOrder-scenario',
  match: { method: 'GET', path: '/orders/:orderId' },
  response: { status: 200 },
};

describe('what the library remembers for itself', () => {
  // The project wipes its dynamic mappings between scenarios: a remembered id then points to nothing, and it is the
  // library's job to forget it, not the project's.
  it('forgets itself without the project asking', async () => {
    const { driver, posted, updated } = fakeWiremock();

    await driver.stub(stub);
    await forgetCaches();
    await driver.stub(stub);

    expect(posted).toHaveLength(2);
    expect(updated).toHaveLength(0);
  });

  // The library owns the lifecycle of the stubs it sets: it removes them from the server by id between scenarios,
  // so the project no longer writes a blunt `deleteDynamicMappings()`.
  it('deletes the stubs it set from the server', async () => {
    const { driver, deleted } = fakeWiremock();

    await driver.stub(stub);
    await forgetCaches();

    expect(deleted).toContain('/__admin/mappings/posé-1');
  });

  // Every reading scans the whole journal: kept across scenarios, it would make each one slower than the last.
  it('empties the journal of calls, once the stubs it set are gone', async () => {
    const { driver, deleted } = fakeWiremock();

    await driver.stub(stub);
    await forgetCaches();

    expect(deleted).toEqual(['/__admin/mappings/posé-1', '/__admin/requests']);
  });

  // Re-fetching the background ids every scenario would cost a full mapping list per stub: deliberately narrower
  // than `forget()`.
  it('leaves the background ids alone', async () => {
    const { driver } = fakeWiremock();

    await expect(driver.recorded('inventory-reserve-stock')).rejects.toThrowError(
      /No mock named/,
    );
  });
});
