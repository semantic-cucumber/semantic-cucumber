import { startJsonServer } from '../../shared/src/json-http-server.ts';
import { requiredEnv } from '../../shared/src/required-env.ts';
import { connectEventPublisher } from './event-publisher-factory.ts';
import { routeRequest } from './routes.ts';
import { createStockStore } from './stock-store-factory.ts';

const dependencies = {
  stock: createStockStore(requiredEnv('DATABASE_URL')),
  events: await connectEventPublisher(requiredEnv('BROKER_URL'), requiredEnv('INVENTORY_TOPIC')),
  authSecret: requiredEnv('AUTH_SECRET'),
};

const port = Number(process.env['PORT'] ?? 3002);
startJsonServer(port, (request) => routeRequest(request, dependencies));
console.log(`inventory listening on ${port}`);
