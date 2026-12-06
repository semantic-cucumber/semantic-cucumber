import { randomUUID } from 'node:crypto';

import { startJsonServer } from '../../shared/src/json-http-server.ts';
import { requiredEnv } from '../../shared/src/required-env.ts';
import { signToken } from '../../shared/src/tokens.ts';
import { connectEventPublisher } from './event-publisher-factory.ts';
import { HttpCatalogGateway } from './http-catalog-gateway.ts';
import { HttpInventoryGateway } from './http-inventory-gateway.ts';
import { HttpPaymentGateway } from './http-payment-gateway.ts';
import { LazyEventPublisher } from './order-events.ts';
import { createOrderStore } from './order-store-factory.ts';
import { routeRequest } from './routes.ts';

const authSecret = requiredEnv('AUTH_SECRET');
const serviceToken = signToken({ kind: 'service', sub: 'orders', rights: ['reserve'] }, authSecret);

const events = new LazyEventPublisher(() => connectEventPublisher(requiredEnv('BROKER_URL'), requiredEnv('ORDERS_TOPIC')));
if (!(await events.warmUp())) console.warn('orders: the broker does not answer; cancellations will be announced once it does.');

const dependencies = {
  store: createOrderStore(requiredEnv('DATABASE_URL')),
  catalog: new HttpCatalogGateway(requiredEnv('CATALOG_URL')),
  inventory: new HttpInventoryGateway(requiredEnv('INVENTORY_URL'), serviceToken),
  payments: new HttpPaymentGateway(requiredEnv('PAYMENTS_URL')),
  events,
  newOrderId: randomUUID,
  authSecret,
};

const port = Number(process.env['PORT'] ?? 3001);
startJsonServer(port, (request) => routeRequest(request, dependencies));
console.log(`orders listening on ${port}`);
