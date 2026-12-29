import { Operation } from '../../src/http/operations/operation';
import { ExternalApiSystem } from '../../src/http/operations/operation-composite';

const onOrder = { method: 'PATCH', path: '/api/orders/:orderId' } as const;

/** Writes of one route: two told apart by their body alone, and one that declares none. */
export function ordersApi() {
  return ExternalApiSystem.create({
    name: 'shop',
    operations: {
      readOrder: Operation.query({ description: 'Read an order', match: { method: 'GET', path: '/api/orders/:orderId' }, response: {} as Record<string, unknown> }),
      shipOrder: Operation.command({ description: 'Ship an order', match: { ...onOrder, body: { matches: [{ status: 'shipped' }] } } }),
      cancelOrder: Operation.command({ description: 'Cancel an order', match: { ...onOrder, body: { matches: [{ status: 'cancelled' }] } } }),
      updateOrder: Operation.command({ description: 'Update an order', match: onOrder }),
    },
  });
}

type Shop = ReturnType<typeof ordersApi>;

export interface BodyCase {
  readonly why: string;
  readonly given: (shop: Shop) => Promise<unknown>;
  readonly written: Record<string, unknown>;
  readonly read: string;
}

async function paidOrderThatReadsShippedOnceShipped(shop: Shop): Promise<void> {
  await shop.shipOrder.succeedsWith(200);
  await shop.cancelOrder.succeedsWith(200);
  await shop.readOrder.succeedsWith(200, { status: 'paid' });
  await shop.readOrder.after(shop.shipOrder).succeedsWith(200, { status: 'shipped' });
}

export const BODY_CASES: readonly BodyCase[] = [
  {
    why: 'follows the write that carries the awaited body',
    given: paidOrderThatReadsShippedOnceShipped,
    written: { status: 'shipped' },
    read: 'shipped',
  },
  {
    why: 'ignores another write of the route',
    given: paidOrderThatReadsShippedOnceShipped,
    written: { status: 'cancelled' },
    read: 'paid',
  },
  {
    why: 'follows each of two writes of one route to its own answer',
    given: async (shop) => {
      await paidOrderThatReadsShippedOnceShipped(shop);
      await shop.readOrder.after(shop.cancelOrder).succeedsWith(200, { status: 'cancelled' });
    },
    written: { status: 'cancelled' },
    read: 'cancelled',
  },
  {
    why: 'follows a mock of the write narrowed by one more condition',
    given: async (shop) => {
      await shop.cancelOrder.whenBody.matches({ reason: 'late' }).succeedsWith(200);
      await shop.readOrder.succeedsWith(200, { status: 'paid' });
      await shop.readOrder.after(shop.cancelOrder).succeedsWith(200, { status: 'cancelled' });
    },
    written: { status: 'cancelled', reason: 'late' },
    read: 'cancelled',
  },
  {
    why: 'follows the awaited body through a mock of a write declaring none',
    given: async (shop) => {
      await shop.shipOrder.succeedsWith(200);
      await shop.updateOrder.succeedsWith(200);
      await shop.readOrder.succeedsWith(200, { status: 'paid' });
      await shop.readOrder.after(shop.shipOrder).succeedsWith(200, { status: 'shipped' });
    },
    written: { status: 'shipped' },
    read: 'shipped',
  },
  {
    why: 'follows a mock asking for the awaited fields and more in one condition',
    given: async (shop) => {
      await shop.updateOrder.whenBody.matches({ status: 'shipped', carrier: 'post' }).succeedsWith(200);
      await shop.readOrder.succeedsWith(200, { status: 'paid' });
      await shop.readOrder.after(shop.shipOrder).succeedsWith(200, { status: 'shipped' });
    },
    written: { status: 'shipped', carrier: 'post' },
    read: 'shipped',
  },
];
