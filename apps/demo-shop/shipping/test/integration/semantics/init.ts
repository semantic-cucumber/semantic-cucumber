import { Actors, initSemantics } from '@semantic-cucumber/cucumber';
import { back } from '@semantic-cucumber/system';

import { Carrier } from './actors/carrier.actor';
import { Customer } from './actors/customer.actor';
import { WarehouseOperator } from './actors/warehouse-operator.actor';

// Defaults match the host ports of ../../../docker-compose.yml; the URLs pick the engines.
const infra = back({ baseUrl: process.env['SHIPPING_URL'] ?? 'http://localhost:3006' })
  .withDatabase({ url: process.env['DATABASE_URL'] ?? 'mysql://root:root@localhost:3307/shop' })
  .withExternalApis({ mockUrl: process.env['PARTNERS_URL'] ?? 'http://localhost:9091' })
  .withBus({
    url: process.env['BROKER_URL'] ?? 'kafka://localhost:9095',
    // The TI topology gives shipping topics of its own (see docker-compose.yml).
    topicPrefix: 'shipping-ti',
    // The demo-shop envelope: the business data under payload, the event as type.
    messageFactories: { envelope: (messageName, payload) => ({ type: messageName, payload }) },
    // The exchange the bench services publish to, when the stack runs RabbitMQ.
    exchange: 'shop',
    clientId: 'shipping-ti',
  });

initSemantics({
  actors: { 'warehouse operator': WarehouseOperator, customer: Customer, carrier: Carrier, visitor: Actors.Anonymous },
  infra,
});
