import { Operation } from '../../src/http/operations/operation';
import { ExternalApiSystem } from '../../src/http/operations/operation-composite';

/** Which mock answers when several accept a request: one table, played by both drivers. */
export function shopApi() {
  return ExternalApiSystem.create({
    name: 'shop',
    operations: {
      readOrder: Operation.query({ description: 'Read an order', match: { method: 'GET', path: '/api/orders/:orderId' }, response: {} as Record<string, unknown> }),
      latestOrder: Operation.query({ description: 'Read the latest order', match: { method: 'GET', path: '/api/orders/latest' }, response: {} as Record<string, unknown> }),
      hideOrder: Operation.command({ description: 'Hide an order', match: { method: 'POST', path: '/api/orders/:orderId/hide' } }),
      renameOrder: Operation.command({ description: 'Rename an order', match: { method: 'POST', path: '/api/orders/:orderId/rename' } }),
    },
  });
}

type Shop = ReturnType<typeof shopApi>;

export interface Answer {
  readonly status: number;
  readonly body?: unknown;
}

export interface OrderCase {
  readonly why: string;
  readonly given: (shop: Shop) => Promise<unknown>;
  /** The writes made on the order before it is read. */
  readonly writes?: readonly ('hide' | 'rename')[];
  /** The order read, 42 unless said. */
  readonly read?: string;
  readonly answer: Answer;
}

const order42 = { orderId: '42' };
const latest = { orderId: 'latest' };

export const ORDER_CASES: readonly OrderCase[] = [
  {
    why: 'takes two mocks of one name posed together',
    given: async (shop) => {
      await shop.readOrder.succeedsWith(200, { v: 1 });
      await Promise.all([shop.readOrder.succeedsWith(200, { v: 2 }), shop.readOrder.succeedsWith(200, { v: 3 })]);
    },
    answer: { status: 200, body: { v: 3 } },
  },
  {
    why: 'keeps the answer after a write above a general mock posed again',
    given: async (shop) => {
      await shop.hideOrder.succeedsWith(200);
      await shop.readOrder.succeedsWith(200, { v: 1 });
      await shop.readOrder.after(shop.hideOrder).whenParams(order42).succeedsWith(200, { v: 'after' });
      await shop.readOrder.succeedsWith(200, { v: 2 });
    },
    writes: ['hide'],
    answer: { status: 200, body: { v: 'after' } },
  },
  {
    why: 'keeps the answer after a write above a mock of one resource',
    given: async (shop) => {
      await shop.hideOrder.succeedsWith(200);
      await shop.readOrder.succeedsWith(200, { v: 1 });
      await shop.readOrder.after(shop.hideOrder).succeedsWith(200, { v: 'after' });
      await shop.readOrder.whenParams(order42).failsWith(404);
    },
    writes: ['hide'],
    answer: { status: 200, body: { v: 'after' } },
  },
  {
    why: 'serves a touched up mock of one resource, covered before the touch',
    given: async (shop) => {
      await shop.readOrder.whenParams(order42).succeedsWith(200, { v: 42 });
      await shop.readOrder.succeedsWith(200, { v: 'general' });
      await shop.readOrder.whenParams(order42).merges(200, { extra: 1 });
    },
    answer: { status: 200, body: { v: 42, extra: 1 } },
  },
  {
    why: 'leaves the mock of one resource above a general one first posed by a touch',
    given: async (shop) => {
      await shop.readOrder.whenParams(order42).failsWith(404);
      await shop.readOrder.merges(200, { currency: 'EUR' });
    },
    answer: { status: 404 },
  },
  {
    why: 'leaves it above when the general one is touched twice',
    given: async (shop) => {
      await shop.readOrder.whenParams(order42).failsWith(404);
      await shop.readOrder.merges(200, { currency: 'EUR' });
      await shop.readOrder.merges(200, { total: 1 });
    },
    answer: { status: 404 },
  },
  {
    why: 'leaves the mock of another route above a general one first posed by a touch',
    given: async (shop) => {
      await shop.latestOrder.succeedsWith(200, { v: 'latest' });
      await shop.readOrder.merges(200, { m: 1 });
    },
    read: 'latest',
    answer: { status: 200, body: { v: 'latest' } },
  },
  {
    why: 'serves a mock of one resource posed while the general one is first touched',
    given: async (shop) => {
      await shop.readOrder.whenParams(latest).failsWith(404);
      await Promise.all([shop.readOrder.merges(200, { m: 1 }), shop.readOrder.whenParams(latest).succeedsWith(200, { v: 'new' })]);
    },
    read: 'latest',
    answer: { status: 200, body: { v: 'new' } },
  },
  {
    why: 'leaves the answer after another write above a general one first posed by a touch',
    given: async (shop) => {
      await shop.hideOrder.succeedsWith(200);
      await shop.renameOrder.succeedsWith(200);
      await shop.readOrder.succeedsWith(200, { v: 1 });
      await shop.readOrder.after(shop.hideOrder).whenParams(order42).succeedsWith(200, { v: 'hidden' });
      await shop.readOrder.after(shop.renameOrder).merges(200, { r: 1 });
    },
    writes: ['hide', 'rename'],
    answer: { status: 200, body: { v: 'hidden' } },
  },
];
