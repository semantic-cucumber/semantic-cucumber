import { randomUUID } from 'node:crypto';

import { startJsonServer } from '../../shared/src/json-http-server.ts';
import { requiredEnv } from '../../shared/src/required-env.ts';
import { signToken } from '../../shared/src/tokens.ts';
import { handleEvent } from './event-handler.ts';
import { connectEventFeed } from './event-feed-factory.ts';
import { connectEventPublisher } from './event-publisher-factory.ts';
import { HttpAddressBook } from './http-address-book.ts';
import { HttpCarrier } from './http-carrier.ts';
import { routeRequest } from './routes.ts';
import { createShipmentStore } from './shipment-store-factory.ts';

const authSecret = requiredEnv('AUTH_SECRET');
const serviceToken = signToken({ kind: 'service', sub: 'shipping', rights: ['read-addresses'] }, authSecret);
const shipments = createShipmentStore(requiredEnv('DATABASE_URL'));
const addresses = new HttpAddressBook(requiredEnv('CUSTOMERS_URL'), serviceToken);

let consuming = false;
const dependencies = {
  shipments,
  carrier: new HttpCarrier(requiredEnv('CARRIER_URL')),
  events: await connectEventPublisher(requiredEnv('BROKER_URL'), requiredEnv('SHIPPING_TOPIC')),
  authSecret,
  carrierWebhookToken: requiredEnv('CARRIER_WEBHOOK_TOKEN'),
  isConsuming: () => consuming,
};

const port = Number(process.env['PORT'] ?? 3006);
startJsonServer(port, (request) => routeRequest(request, dependencies));

const feed = await connectEventFeed(requiredEnv('BROKER_URL'), [requiredEnv('INVENTORY_TOPIC'), requiredEnv('ORDERS_TOPIC')]);
await feed.start(async (message) => {
  const handled = await handleEvent(message, { shipments, addresses, newShipmentId: randomUUID });
  if (handled !== undefined) console.log(`${handled.event}: ${handled.outcome}`);
});
consuming = true;
console.log(`shipping listening on ${port}`);
