import { UseCases, Messages, type Actor, type MessageDelivery } from '../../src/index';

/**
 * Compiled, never run: an action says how it is triggered.
 */
UseCases.create({
  description: 'Read an order',
  http: { route: { method: 'GET', path: '/orders/:id' }, access: 'authenticated', exec: (http) => http.call({ params: { id: '1' } }) },
});
const placeOrder = UseCases.create({
  description: 'Place an order',
  http: {
    current: { route: { method: 'POST', path: '/orders' }, access: 'authenticated', exec: (http, { sku }: { sku: string }) => http.call({ body: { sku } }) },
    legacy: { route: { method: 'POST', path: '/api/orders' }, access: 'authenticated', exec: (http, { sku, quantity }: { sku: string; quantity: number }) => http.call({ body: { sku, quantity } }) },
  },
});

declare const buyer: Actor;
void buyer.performs(placeOrder.by('current'), { sku: 'mug' });
void buyer.performs(placeOrder.by('legacy'), { sku: 'mug', quantity: 2 });
// @ts-expect-error — each trigger takes its own arguments.
void buyer.performs(placeOrder.by('current'), 'mug', 2);
// @ts-expect-error — a use case of several triggers is played through one of them.
void buyer.performs(placeOrder, 'mug');
// @ts-expect-error — only a declared trigger.
placeOrder.by('V3');

UseCases.create({
  description: 'Place an order',
  // @ts-expect-error — the variants of a route are gone: each endpoint is a trigger.
  http: {
    route: { current: { method: 'POST', path: '/orders' }, legacy: { method: 'POST', path: '/api/orders' } },
    access: 'authenticated',
    exec: () => 1,
  },
});
UseCases.create({
  description: 'Read an order',
  // @ts-expect-error — no variant to choose any more.
  http: { route: { method: 'GET', path: '/orders/:id' }, access: 'public', exec: (http) => http.call({ variant: 'legacy' }) },
});

// @ts-expect-error — an action nothing triggers.
UseCases.create({ description: 'Read an order' });

// @ts-expect-error — the route is an object, no longer 'METHOD /path'.
UseCases.create({ description: 'Read an order', http: { route: 'GET /orders/:id', access: 'public', exec: () => 1 } });

// @ts-expect-error — a route says its method.
UseCases.create({ description: 'Read an order', http: { route: { path: '/orders/:id' }, access: 'public', exec: () => 1 } });

// @ts-expect-error — a method HTTP knows.
UseCases.create({ description: 'Read an order', http: { route: { method: 'FETCH', path: '/orders/:id' }, access: 'public', exec: () => 1 } });

// @ts-expect-error — the http section says who may call it.
UseCases.create({ description: 'Read an order', http: { route: { method: 'GET', path: '/orders/:id' }, exec: () => 1 } });

// @ts-expect-error — httpAction is gone.
UseCases.httpAction({ description: 'Read an order', route: 'GET /orders/:id', access: 'public', exec: () => 1 });

const orderConfirmed = Messages.create<{ orderId: string }>({ topic: 'inventory', name: 'OrderConfirmed', key: (payload) => payload.orderId });

const notifyOrderConfirmed = UseCases.create({ description: 'Tell the customer their order is confirmed', message: orderConfirmed });
UseCases.create({
  description: 'Place an order',
  http: { route: { method: 'POST', path: '/orders' }, access: 'authenticated', exec: (http) => http.call() },
  message: orderConfirmed,
});

declare const incoming: MessageDelivery;
// @ts-expect-error — the step delivers the event; the tag @use-case says which use case the scenario tests.
void incoming.trigger(notifyOrderConfirmed, { orderId: 'o-1' });
// @ts-expect-error — the payload is the event's.
void incoming.deliver(orderConfirmed, { sku: 'A' });
void incoming.deliver(orderConfirmed, { orderId: 'o-1' });
void incoming.deliver({ name: 'OrderCancelled', topic: 'orders', key: 's-1' }, { orderId: 's-1' });

declare const customer: Actor;
// @ts-expect-error — only a message triggers it.
void customer.performs(notifyOrderConfirmed);

// @ts-expect-error — no more id nor send: the factory of the channel shapes the message.
Messages.create({ id: 'OrderConfirmed', topic: 'inventory', send: (type: string) => ({ type }) });

// @ts-expect-error — the key reads the payload the event declares.
Messages.create<{ orderId: string }>({ topic: 'inventory', name: 'OrderConfirmed', key: (payload) => payload.sku });
