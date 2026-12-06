import { MongoClient } from 'mongodb';

import { startJsonServer } from '../../shared/src/json-http-server.ts';
import { requiredEnv } from '../../shared/src/required-env.ts';
import { connectEventPublisher } from './event-publisher-factory.ts';
import { HttpCustomerDirectory } from './http-customer-directory.ts';
import { MongoProductStore } from './mongo-product-store.ts';
import { MongoReviewStore } from './mongo-review-store.ts';
import { routeRequest } from './routes.ts';

// The database is the one the URL names (`mongodb://…/catalog`).
const mongo = await new MongoClient(requiredEnv('MONGO_URL')).connect();
const store = new MongoProductStore(mongo.db());

const dependencies = {
  products: store,
  history: store,
  events: await connectEventPublisher(requiredEnv('BROKER_URL'), requiredEnv('CATALOG_TOPIC')),
  reviews: new MongoReviewStore(mongo.db()),
  customers: new HttpCustomerDirectory(requiredEnv('CUSTOMERS_URL')),
  now: Date.now,
  authSecret: requiredEnv('AUTH_SECRET'),
};

const port = Number(process.env['PORT'] ?? 3005);
startJsonServer(port, (request) => routeRequest(request, dependencies));
console.log(`catalog listening on ${port}`);
