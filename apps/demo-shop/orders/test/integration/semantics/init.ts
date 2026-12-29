import { Actors, initSemantics } from '@semantic-cucumber/cucumber';
import { back } from '@semantic-cucumber/system';

import { Customer } from './actors/customer.actor';
import { SupportAgent } from './actors/support-agent.actor';

// Defaults match the host ports of ../../../docker-compose.yml; DATABASE_URL picks the engine.
const infra = back({ baseUrl: process.env['ORDERS_URL'] ?? 'http://localhost:3001' })
  .withDatabase({ url: process.env['DATABASE_URL'] ?? 'mysql://root:root@localhost:3307/shop' })
  .withExternalApis({ mockUrl: process.env['PARTNERS_URL'] ?? 'http://localhost:9091' })
  .withBus({
    url: process.env['BROKER_URL'] ?? 'kafka://localhost:9095',
    topicPrefix: 'shop',
    // The exchange the bench services publish to, when the stack runs RabbitMQ.
    exchange: 'shop',
    clientId: 'orders-ti',
  });

initSemantics({
  actors: { customer: Customer, 'support agent': SupportAgent, visitor: Actors.Anonymous },
  infra,
});
