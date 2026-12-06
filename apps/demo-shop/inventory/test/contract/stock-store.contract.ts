import { randomUUID } from 'node:crypto';

import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';

import type { Restocking } from '../../src/restock.ts';
import type { StockStore } from '../../src/reserve-stock.ts';
import type { StockLevels } from '../../src/stock-levels.ts';

export interface StockStoreFixture {
  readonly store: StockStore & StockLevels & Restocking;
  seed(sku: string, available: number): Promise<void>;
  remove(sku: string): Promise<void>;
  close(): Promise<void>;
}

// One suite, played against every adapter: a failure names the adapter that breaks
// the port, where an integration test would only see a wrong order status.
export function describeStockStoreContract(
  engine: string,
  databaseUrl: string | undefined,
  connect: (databaseUrl: string) => StockStoreFixture,
): void {
  describe.skipIf(databaseUrl === undefined)(`the stock store on ${engine}`, () => {
    let fixture: StockStoreFixture;
    const seededSkus: string[] = [];

    beforeAll(() => {
      fixture = connect(databaseUrl!);
    });

    afterEach(async () => {
      await Promise.all(seededSkus.splice(0).map((sku) => fixture.remove(sku)));
    });

    afterAll(async () => {
      await fixture.close();
    });

    async function seededSku(available: number): Promise<string> {
      const sku = `contract-${randomUUID()}`;
      seededSkus.push(sku);
      await fixture.seed(sku, available);
      return sku;
    }

    it('takes the units when enough are available', async () => {
      const sku = await seededSku(5);

      expect(await fixture.store.tryTake(sku, 2)).toBe(true);
      expect(await fixture.store.available(sku)).toBe(3);
    });

    it('takes the very last units', async () => {
      const sku = await seededSku(2);

      expect(await fixture.store.tryTake(sku, 2)).toBe(true);
      expect(await fixture.store.available(sku)).toBe(0);
    });

    it('takes nothing when too few units are available', async () => {
      const sku = await seededSku(1);

      expect(await fixture.store.tryTake(sku, 2)).toBe(false);
      expect(await fixture.store.available(sku)).toBe(1);
    });

    it('gives the last units to only one of two concurrent orders', async () => {
      const sku = await seededSku(2);

      const outcomes = await Promise.all([fixture.store.tryTake(sku, 2), fixture.store.tryTake(sku, 2)]);

      expect(outcomes.filter(Boolean)).toHaveLength(1);
      expect(await fixture.store.available(sku)).toBe(0);
    });

    it('puts units back on top of those available', async () => {
      const sku = await seededSku(1);

      await fixture.store.putBack(sku, 2);

      expect(await fixture.store.available(sku)).toBe(3);
    });

    it('reads the stock of the products it holds among those asked, a day announced with it', async () => {
      const held = await seededSku(3);
      const short = await seededSku(0);
      await fixture.store.expectBack(short, '2026-11-02');

      const levels = await fixture.store.levelsOf([short, held, `contract-${randomUUID()}`]);

      expect(levels).toEqual(
        [{ sku: held, available: 3 }, { sku: short, available: 0, expectedBack: '2026-11-02' }].sort((left, right) => left.sku.localeCompare(right.sku)),
      );
    });

    it('receives units on top of those available, says how many there were, and forgets the day announced', async () => {
      const sku = await seededSku(0);
      await fixture.store.expectBack(sku, '2026-11-02');

      expect(await fixture.store.receive(sku, 4)).toBe(0);
      expect(await fixture.store.level(sku)).toEqual({ sku, available: 4 });
    });

    it('receives nothing and announces nothing for a product it does not hold', async () => {
      const sku = `contract-${randomUUID()}`;

      expect(await fixture.store.receive(sku, 1)).toBeUndefined();
      expect(await fixture.store.expectBack(sku, '2026-11-02')).toBe(false);
      expect(await fixture.store.level(sku)).toBeUndefined();
    });

    it('counts no unit for an unknown sku, and takes none', async () => {
      const sku = `contract-${randomUUID()}`;

      expect(await fixture.store.available(sku)).toBe(0);
      expect(await fixture.store.tryTake(sku, 1)).toBe(false);
    });
  });
}
