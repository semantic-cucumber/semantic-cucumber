import { Operation, Systems } from '@semantic-cucumber/system';

import { signToken } from '../../../../../shared/src/tokens.ts';
import { AUTH_SECRET } from '../auth-secret';

// The token orders must present to inventory. As a stub constraint it is coverage:
// were orders to stop sending it, the reservation would find no stub and fail.
const ORDERS_SERVICE_TOKEN = signToken({ kind: 'service', sub: 'orders', rights: ['reserve'] }, AUTH_SECRET);

const reserveTheStockOfAnOrder = Operation.command({
  description: 'Reserve the stock of an order',
  match: { method: 'POST', path: '/reservations', headers: { Authorization: `Bearer ${ORDERS_SERVICE_TOKEN}` } },
});

const releaseTheStockOfAnOrder = Operation.command({
  description: 'Release the stock of an order',
  match: { method: 'POST', path: '/releases', headers: { Authorization: `Bearer ${ORDERS_SERVICE_TOKEN}` } },
});

/** The inventory service as orders sees it: a partner taking and giving back the stock of orders. */
export const inventory = Systems.ExternalAPI.create({
  backend: 'inventory',
  name: 'reservations',
  operations: {
    reserveStock: reserveTheStockOfAnOrder,
    releaseStock: releaseTheStockOfAnOrder,
  },
});
