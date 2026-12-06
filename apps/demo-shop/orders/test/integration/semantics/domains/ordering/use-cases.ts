import { UseCases } from '@semantic-cucumber/cucumber';

// One use case, two endpoints: the legacy route is kept for the clients written before /orders.
// Any actor may try it: the customer is whoever the token authenticates, never a field of the body.
export const placeOrder = UseCases.create({
  description: 'Place an order',
  http: {
    current: {
      route: { method: 'POST', path: '/orders' },
      access: 'restricted',
      exec: (http, { sku, quantity, giftWrap = false, idempotencyKey }: { sku: string; quantity: number; giftWrap?: boolean; idempotencyKey?: string }) =>
        http.call<{ id: string }>({
          body: giftWrap ? { sku, quantity, giftWrap } : { sku, quantity },
          ...(idempotencyKey === undefined ? {} : { headers: { 'Idempotency-Key': idempotencyKey } }),
        }),
    },
    legacy: {
      route: { method: 'POST', path: '/api/orders' },
      access: 'restricted',
      exec: (http, { sku, quantity }: { sku: string; quantity: number }) => http.call<{ id: string }>({ body: { sku, quantity } }),
    },
  },
});

// The customer's own orders: the token says whose.
export const listOrders = UseCases.create({
  description: 'List my orders',
  http: {
    route: { method: 'GET', path: '/orders' },
    access: 'restricted',
    exec: (http) => http.call<{ id: string }[]>(),
  },
});

export const cancelOrder = UseCases.create({
  description: 'Cancel an order',
  http: {
    route: { method: 'POST', path: '/orders/:id/cancel' },
    access: 'restricted',
    exec: (http, { orderId }: { orderId: string }) => http.call({ params: { id: orderId } }),
  },
});

export const hideOrder = UseCases.create({
  description: 'Hide an order from the history',
  http: {
    route: { method: 'POST', path: '/orders/:id/hide' },
    access: 'restricted',
    exec: (http, { orderId }: { orderId: string }) => http.call({ params: { id: orderId } }),
  },
});

export const refundOrder = UseCases.create({
  description: 'Refund an order',
  http: {
    route: { method: 'POST', path: '/orders/:id/refund' },
    access: 'restricted',
    exec: (http, { orderId }: { orderId: string }) => http.call({ params: { id: orderId } }),
  },
});
