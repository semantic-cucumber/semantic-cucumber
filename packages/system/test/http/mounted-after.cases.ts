import { Operation } from '../../src/http/operations/operation';
import { ExternalApiSystem } from '../../src/http/operations/operation-composite';

export const MOUNT_POINTS = { shop: '/shop', warehouse: '/warehouse' };

/** Two APIs under a mount point each and one at the root, a write on any of them bringing in a read of any other. */
export function mountedApis() {
  const read = () => Operation.query({ description: 'Read an order', match: { method: 'GET', path: '/api/orders/:orderId' }, response: {} as Record<string, unknown> });
  const write = () => Operation.command({ description: 'Hide an order', match: { method: 'POST', path: '/api/orders/:orderId/hide' } });
  return {
    shop: ExternalApiSystem.create({ name: 'shop', operations: { readOrder: read(), hideOrder: write() } }),
    warehouse: ExternalApiSystem.create({ name: 'warehouse', operations: { hideStock: write() } }),
    billing: ExternalApiSystem.create({ name: 'billing', operations: { readInvoice: Operation.query({ description: 'Read an invoice', match: { method: 'GET', path: '/api/invoices/:orderId' }, response: {} as Record<string, unknown> }), cancel: write() } }),
  };
}

type Apis = ReturnType<typeof mountedApis>;

export interface MountedCase {
  readonly why: string;
  readonly given: (apis: Apis) => Promise<unknown>;
  readonly write: string;
  readonly read: string;
}

const before = { v: 'before' };
const after = { v: 'after' };

export const MOUNTED_CASES: readonly MountedCase[] = [
  {
    why: 'follows a write of the same mounted API',
    given: async ({ shop }) => {
      await shop.hideOrder.succeedsWith(200);
      await shop.readOrder.succeedsWith(200, before);
      await shop.readOrder.after(shop.hideOrder).succeedsWith(200, after);
    },
    write: '/shop/api/orders/42/hide',
    read: '/shop/api/orders/42',
  },
  {
    why: 'follows a write of an API mounted elsewhere',
    given: async ({ shop, warehouse }) => {
      await warehouse.hideStock.succeedsWith(200);
      await shop.readOrder.succeedsWith(200, before);
      await shop.readOrder.after(warehouse.hideStock).succeedsWith(200, after);
    },
    write: '/warehouse/api/orders/42/hide',
    read: '/shop/api/orders/42',
  },
  {
    why: 'follows a write of a mounted API from an API at the root',
    given: async ({ shop, billing }) => {
      await shop.hideOrder.succeedsWith(200);
      await billing.readInvoice.succeedsWith(200, before);
      await billing.readInvoice.after(shop.hideOrder).succeedsWith(200, after);
    },
    write: '/shop/api/orders/42/hide',
    read: '/api/invoices/42',
  },
  {
    why: 'follows a write of an API at the root from a mounted API',
    given: async ({ shop, billing }) => {
      await billing.cancel.succeedsWith(200);
      await shop.readOrder.succeedsWith(200, before);
      await shop.readOrder.after(billing.cancel).succeedsWith(200, after);
    },
    write: '/api/orders/42/hide',
    read: '/shop/api/orders/42',
  },
];
