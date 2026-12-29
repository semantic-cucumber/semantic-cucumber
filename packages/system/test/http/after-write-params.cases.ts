import { Operation } from '../../src/http/operations/operation';
import { ExternalApiSystem } from '../../src/http/operations/operation-composite';

export function hiddenOrdersApi() {
  return ExternalApiSystem.create({
    name: 'shop',
    operations: {
      readOrder: Operation.query({ description: 'Read an order', match: { method: 'GET', path: '/api/orders/:orderId' }, response: {} as Record<string, unknown> }),
      hideOrder: Operation.command({ description: 'Hide an order', match: { method: 'POST', path: '/api/shops/:shopId/orders/:orderId/hide' } }),
    },
  });
}

type Shop = ReturnType<typeof hiddenOrdersApi>;

export interface ParamsCase {
  readonly why: string;
  readonly given: (shop: Shop) => Promise<unknown>;
  readonly hidden: { readonly orderId: string; readonly body?: Record<string, unknown>; readonly shopId?: string };
  /** What the write is answered with. */
  readonly answered: number;
  readonly read: string;
}

const order7 = { orderId: '7' };

const visible = (shop: Shop) => shop.readOrder.succeedsWith(200, { status: 'visible' });
const hiddenOnceOrder7Is = (shop: Shop) => shop.readOrder.after(shop.hideOrder.whenParams(order7)).succeedsWith(200, { status: 'hidden' });

async function anyOrderHidden(shop: Shop): Promise<void> {
  await shop.hideOrder.succeedsWith(200);
  await visible(shop);
  await hiddenOnceOrder7Is(shop);
}

const followsWriteAnswered = (status: number) => async (shop: Shop): Promise<void> => {
  await shop.hideOrder.succeedsWith(status);
  await visible(shop);
  await hiddenOnceOrder7Is(shop);
};

export const PARAMS_CASES: readonly ParamsCase[] = [
  { why: 'follows a write answered 201', given: followsWriteAnswered(201), hidden: order7, answered: 201, read: 'hidden' },
  { why: 'follows a write answered 204', given: followsWriteAnswered(204), hidden: order7, answered: 204, read: 'hidden' },
  { why: 'follows the awaited order through a mock of any order', given: anyOrderHidden, hidden: order7, answered: 200, read: 'hidden' },
  { why: 'ignores the write of another order', given: anyOrderHidden, hidden: { orderId: '8' }, answered: 200, read: 'visible' },
  {
    why: 'follows it through a mock of any order posed after the answer',
    given: async (shop) => {
      await visible(shop);
      await hiddenOnceOrder7Is(shop);
      await shop.hideOrder.succeedsWith(200);
    },
    hidden: order7,
    answered: 200,
    read: 'hidden',
  },
  {
    why: 'leaves a later refusal of that order answering',
    given: async (shop) => {
      await shop.hideOrder.succeedsWith(200);
      await shop.hideOrder.whenParams(order7).failsWith(409);
      await visible(shop);
      await hiddenOnceOrder7Is(shop);
    },
    hidden: order7,
    answered: 409,
    read: 'visible',
  },
  {
    why: 'leaves a later refusal of some bodies answering',
    given: async (shop) => {
      await shop.hideOrder.succeedsWith(200);
      await shop.hideOrder.whenBody.matches({ reason: 'fraud' }).failsWith(409);
      await visible(shop);
      await hiddenOnceOrder7Is(shop);
    },
    hidden: { orderId: '7', body: { reason: 'fraud' } },
    answered: 409,
    read: 'visible',
  },
  {
    why: 'follows it when a mock of any order covers an older one of that order',
    given: async (shop) => {
      await shop.hideOrder.whenParams(order7).succeedsWith(200);
      await anyOrderHidden(shop);
    },
    hidden: order7,
    answered: 200,
    read: 'hidden',
  },
  {
    why: 'leaves a later refusal of another param answering',
    given: async (shop) => {
      await shop.hideOrder.succeedsWith(200);
      await shop.hideOrder.whenParams({ shopId: '2' }).failsWith(403);
      await visible(shop);
      await hiddenOnceOrder7Is(shop);
    },
    hidden: { orderId: '7', shopId: '2' },
    answered: 403,
    read: 'visible',
  },
  {
    why: 'keeps the order of the mocks posed after that of any order',
    given: async (shop) => {
      await shop.hideOrder.succeedsWith(200);
      await shop.hideOrder.whenBody.matches({ reason: 'fraud' }).failsWith(409);
      await shop.hideOrder.whenParams({ orderId: '8' }).failsWith(500);
      await visible(shop);
      await hiddenOnceOrder7Is(shop);
    },
    hidden: { orderId: '8', body: { reason: 'fraud' } },
    answered: 500,
    read: 'visible',
  },
  {
    why: 'follows it beside a later refusal of that order in one shop only',
    given: async (shop) => {
      await shop.hideOrder.succeedsWith(200);
      await shop.hideOrder.whenParams({ orderId: '7', shopId: '2' }).failsWith(403);
      await visible(shop);
      await hiddenOnceOrder7Is(shop);
    },
    hidden: order7,
    answered: 200,
    read: 'hidden',
  },
];
