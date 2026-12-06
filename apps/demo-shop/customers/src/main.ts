import { randomUUID } from 'node:crypto';

import { startJsonServer } from '../../shared/src/json-http-server.ts';
import { requiredEnv } from '../../shared/src/required-env.ts';
import { createCustomerStore } from './customer-store-factory.ts';
import { connectEventPublisher } from './event-publisher-factory.ts';
import { routeRequest } from './routes.ts';

const store = createCustomerStore(requiredEnv('DATABASE_URL'));

const dependencies = {
  accounts: store,
  addresses: store,
  events: await connectEventPublisher(requiredEnv('BROKER_URL'), requiredEnv('CUSTOMERS_TOPIC')),
  newCustomerId: randomUUID,
  newAddressId: randomUUID,
  now: Date.now,
  authSecret: requiredEnv('AUTH_SECRET'),
};

const port = Number(process.env['PORT'] ?? 3004);
startJsonServer(port, (request) => routeRequest(request, dependencies));
console.log(`customers listening on ${port}`);
