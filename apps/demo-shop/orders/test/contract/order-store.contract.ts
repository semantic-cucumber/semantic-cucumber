import { randomUUID } from 'node:crypto';

import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';

import type { OrderHiding, OrderHistory, OrderLookup } from '../../src/order-transitions.ts';
import type { Order, OrderStatus, OrderStore } from '../../src/place-order.ts';

export interface StoredOrder {
  readonly customer: string;
  readonly sku: string;
  readonly quantity: number;
  readonly status: OrderStatus;
  readonly unit_price: number;
  readonly visibility: 'SHOWN' | 'HIDDEN';
  readonly packaging: 'PLAIN' | 'GIFT_WRAPPED';
}

export interface OrderStoreFixture {
  readonly store: OrderStore & OrderLookup & OrderHiding & OrderHistory;
  readOrder(orderId: string): Promise<StoredOrder | undefined>;
  auditEventsOf(orderId: string): Promise<string[]>;
  remove(orderId: string): Promise<void>;
  close(): Promise<void>;
}

// One suite, played against every adapter: a failure names the adapter that breaks
// the port, where an integration test would only see a missing row.
export function describeOrderStoreContract(
  engine: string,
  databaseUrl: string | undefined,
  connect: (databaseUrl: string) => OrderStoreFixture,
): void {
  describe.skipIf(databaseUrl === undefined)(`the order store on ${engine}`, () => {
    let fixture: OrderStoreFixture;
    const insertedIds: string[] = [];

    beforeAll(() => {
      fixture = connect(databaseUrl!);
    });

    afterEach(async () => {
      await Promise.all(insertedIds.splice(0).map((orderId) => fixture.remove(orderId)));
    });

    afterAll(async () => {
      await fixture.close();
    });

    async function insertedOrder(changes: Partial<Order> = {}): Promise<Order> {
      const order: Order = { id: randomUUID(), customer: 'alice@demo-shop.test', sku: 'mug-blue', quantity: 2, status: 'PLACED', unitPrice: 1290, giftWrap: false, ...changes };
      insertedIds.push(order.id);
      await fixture.store.insert(order);
      return order;
    }

    it('records a placed order with its fields', async () => {
      const order = await insertedOrder();

      expect(await fixture.readOrder(order.id)).toEqual({
        customer: 'alice@demo-shop.test',
        sku: 'mug-blue',
        quantity: 2,
        status: 'PLACED',
        unit_price: 1290,
        visibility: 'SHOWN',
        packaging: 'PLAIN',
      });
    });

    it('records a gift wrapping, and reads it back on the order', async () => {
      const order = await insertedOrder({ giftWrap: true });

      expect((await fixture.readOrder(order.id))?.packaging).toBe('GIFT_WRAPPED');
      expect((await fixture.store.find(order.id))?.giftWrap).toBe(true);
    });

    it("gives a customer's shown orders, the latest placed first, without the hidden ones nor anybody else's", async () => {
      const customer = `${randomUUID()}@demo-shop.test`;
      const first = await insertedOrder({ customer });
      await new Promise((resolve) => setTimeout(resolve, 20));
      const second = await insertedOrder({ customer });
      const hidden = await insertedOrder({ customer });
      await fixture.store.hide(hidden.id);
      await insertedOrder({ customer: `${randomUUID()}@demo-shop.test` });

      expect((await fixture.store.shownOrdersOf(customer)).map((order) => order.id)).toEqual([second.id, first.id]);
    });

    it('audits the placement in the audit base', async () => {
      const order = await insertedOrder();

      expect(await fixture.auditEventsOf(order.id)).toEqual(['PLACED']);
    });

    it('finds a recorded order by its id', async () => {
      const order = await insertedOrder();

      expect(await fixture.store.find(order.id)).toEqual(order);
    });

    it('finds nothing for an unknown id', async () => {
      expect(await fixture.store.find(randomUUID())).toBeUndefined();
    });

    it('changes the status of the order, and audits the change too', async () => {
      const order = await insertedOrder();

      await fixture.store.updateStatus(order.id, 'CONFIRMED');

      expect((await fixture.readOrder(order.id))?.status).toBe('CONFIRMED');
      expect((await fixture.auditEventsOf(order.id)).sort()).toEqual(['CONFIRMED', 'PLACED']);
    });

    it('hides the order from its customer, without changing its status nor auditing it', async () => {
      const order = await insertedOrder();

      await fixture.store.hide(order.id);

      expect(await fixture.readOrder(order.id)).toMatchObject({ status: 'PLACED', visibility: 'HIDDEN' });
      expect(await fixture.auditEventsOf(order.id)).toEqual(['PLACED']);
    });
  });
}
