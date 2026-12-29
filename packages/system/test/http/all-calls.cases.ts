import { Operation } from '../../src/http/operations/operation';
import { ExternalApiSystem } from '../../src/http/operations/operation-composite';

const onOrder = { method: 'PATCH', path: '/api/orders/:orderId' } as const;

export function shopApi() {
  return ExternalApiSystem.create({
    name: 'shop',
    operations: {
      readOrder: Operation.query({ description: 'Read an order', match: { method: 'GET', path: '/api/orders/:orderId' }, response: {} as Record<string, unknown> }),
      shipOrder: Operation.command({ description: 'Ship an order', match: { ...onOrder, body: { matches: [{ status: 'shipped' }] } } }),
      cancelOrder: Operation.command({ description: 'Cancel an order', match: { ...onOrder, body: { matches: [{ status: 'cancelled' }] } } }),
    },
  });
}

type Shop = ReturnType<typeof shopApi>;

export interface AllCase {
  readonly why: string;
  readonly given: (shop: Shop) => Promise<unknown>;
  readonly sent: readonly { readonly method: string; readonly body?: Record<string, unknown> }[];
  readonly read: (shop: Shop) => Promise<readonly { readonly method: string; readonly bodyText: string }[]>;
  readonly all: readonly string[];
}

const shipped = { method: 'PATCH', body: { status: 'shipped' } };
const cancelled = { method: 'PATCH', body: { status: 'cancelled' } };

export const ALL_CASES: readonly AllCase[] = [
  {
    why: 'reads the calls a command mocked by the scenario served',
    given: (shop) => shop.shipOrder.succeedsWith(200),
    sent: [shipped],
    read: (shop) => shop.shipOrder.all(),
    all: ['{"status":"shipped"}'],
  },
  {
    why: 'reads the calls a read mocked by the scenario served',
    given: (shop) => shop.readOrder.succeedsWith(200, { status: 'paid' }),
    sent: [{ method: 'GET' }],
    read: (shop) => shop.readOrder.all(),
    all: [''],
  },
  {
    why: 'leaves out the calls of another command of the route',
    given: async (shop) => {
      await shop.shipOrder.succeedsWith(200);
      await shop.cancelOrder.succeedsWith(200);
    },
    sent: [cancelled, shipped],
    read: (shop) => shop.shipOrder.all(),
    all: ['{"status":"shipped"}'],
  },
];
