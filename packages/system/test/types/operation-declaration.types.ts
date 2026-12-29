import { Operation } from '../../src/index';

/** Compiled, never run: the query parameters of an operation are declared beside its `match`, never in it. */
const listOrders = Operation.query({
  description: 'List the orders of a customer',
  match: { method: 'GET', path: '/v1/orders' },
  query: ['customerId'],
});
void listOrders;

const misplacedQuery = Operation.query({
  description: 'List the orders of a customer',
  match: {
    method: 'GET',
    path: '/v1/orders',
    // @ts-expect-error — placed in `match`, the query parameters would be ignored and every call would read none.
    query: ['customerId'],
  },
});
void misplacedQuery;

const misplacedCommandQuery = Operation.command({
  description: 'Cancel the orders of a customer',
  match: {
    method: 'DELETE',
    path: '/v1/orders',
    // @ts-expect-error — a command declares its query parameters beside `match` too.
    query: ['customerId'],
  },
});
void misplacedCommandQuery;

Operation.query({ description: 'Read the orders', match: { method: 'GET', path: '/api/orders' } });
// @ts-expect-error a mistyped method would leave a mock that never answers.
Operation.query({ description: 'Read the orders', match: { method: 'PSOT', path: '/api/orders' } });
