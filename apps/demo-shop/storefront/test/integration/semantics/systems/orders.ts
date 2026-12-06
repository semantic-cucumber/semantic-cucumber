import { Operation, Systems } from '@semantic-cucumber/system';

const placeOrder = Operation.command({
  description: 'Place an order',
  match: { method: 'POST', path: '/orders' },
});

const myOrders = Operation.query({
  description: 'List my orders',
  match: { method: 'GET', path: '/orders' },
});

const orderById = Operation.query({
  description: 'Read an order',
  match: { method: 'GET', path: '/orders/:orderId' },
});

const cancelOrder = Operation.command({
  description: 'Cancel an order',
  match: { method: 'POST', path: '/orders/:orderId/cancel' },
});

const hideOrder = Operation.command({
  description: 'Hide an order from my history',
  match: { method: 'POST', path: '/orders/:orderId/hide' },
});

export const orders = Systems.ExternalAPI.create({ name: 'orders', operations: { placeOrder, myOrders, orderById, cancelOrder, hideOrder } });
