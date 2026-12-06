import { UseCases } from '@semantic-cucumber/cucumber';

/** What inventory answers: the response type lives with the action, so `did(reserveStock)` is typed. */
export type Reservation = { outcome: string };

export const reserveStock = UseCases.create({
  description: 'Reserve the stock of an order',
  http: {
    route: { method: 'POST', path: '/reservations' },
    access: 'restricted',

    exec: (http, { orderId, customer, sku, quantity }: { orderId: string; customer: string; sku: string; quantity: number }) =>
      http.call<Reservation>({ body: { orderId, customer, sku, quantity } }),
  },
});

export type StockLevels = { sku: string; available: number; expectedBack?: string }[];

// Anybody: the storefront tells a visitor what is out of stock.
export const readStock = UseCases.create({
  description: 'Read the stock of products',
  http: {
    route: { method: 'GET', path: '/stock' },
    access: 'public',
    exec: (http, { skus }: { skus: string }) => http.call<StockLevels>({ query: `?skus=${skus}` }),
  },
});

export const restock = UseCases.create({
  description: 'Restock a product',
  http: {
    route: { method: 'POST', path: '/restocks' },
    access: 'restricted',
    exec: (http, { restocked }: { restocked: { sku: string; quantity?: number; expectedBack?: string } }) => http.call({ body: restocked }),
  },
});

export const releaseStock = UseCases.create({
  description: 'Release the stock of an order',
  http: {
    route: { method: 'POST', path: '/releases' },
    access: 'restricted',

    exec: (http, { orderId, sku, quantity }: { orderId: string; sku: string; quantity: number }) =>
      http.call({ body: { orderId, sku, quantity } }),
  },
});
