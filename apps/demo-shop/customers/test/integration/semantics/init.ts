import { Actors, initSemantics } from '@semantic-cucumber/cucumber';
import { back } from '@semantic-cucumber/system';

import { Customer } from './actors/customer.actor';
import { InternalService } from './actors/internal-service.actor';
import { SupportAgent } from './actors/support-agent.actor';

// Defaults match the host ports of ../../../docker-compose.yml; the URLs pick the engines.
const infra = back({ baseUrl: process.env['CUSTOMERS_URL'] ?? 'http://localhost:3004' })
  .withDatabase({ url: process.env['DATABASE_URL'] ?? 'mysql://root:root@localhost:3307/shop' })
  .withBus({
    url: process.env['BROKER_URL'] ?? 'kafka://localhost:9095',
    topicPrefix: 'shop',
    // The exchange the bench services publish to, when the stack runs RabbitMQ.
    exchange: 'shop',
    clientId: 'customers-ti',
  });

initSemantics({
  actors: { customer: Customer, 'support agent': SupportAgent, visitor: Actors.Anonymous, 'internal service': InternalService },
  infra,
});
