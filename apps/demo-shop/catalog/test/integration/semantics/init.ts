import { Actors, initSemantics } from '@semantic-cucumber/cucumber';
import { back } from '@semantic-cucumber/system';

import { Customer } from './actors/customer.actor';
import { Merchandiser } from './actors/merchandiser.actor';

// Defaults match the host ports of ../../../docker-compose.yml.
const infra = back({ baseUrl: process.env['CATALOG_URL'] ?? 'http://localhost:3005' })
  .withDatabase({ url: process.env['MONGO_URL'] ?? 'mongodb://localhost:27018/catalog' })
  .withExternalApis({ mockUrl: process.env['PARTNERS_URL'] ?? 'http://localhost:9091' })
  .withBus({
    url: process.env['BROKER_URL'] ?? 'kafka://localhost:9095',
    topicPrefix: 'shop',
    // The exchange the bench services publish to, when the stack runs RabbitMQ.
    exchange: 'shop',
    clientId: 'catalog-ti',
  });

initSemantics({
  actors: { merchandiser: Merchandiser, customer: Customer, visitor: Actors.Anonymous },
  infra,
});
