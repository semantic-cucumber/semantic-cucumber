import { Actors, initSemantics } from '@semantic-cucumber/cucumber';
import { back } from '@semantic-cucumber/system';

import { InternalService } from './actors/internal-service.actor';
import { WarehouseOperator } from './actors/warehouse-operator.actor';

// Defaults match the host ports of ../../../docker-compose.yml; the URLs pick the engines.
const infra = back({ baseUrl: process.env['INVENTORY_URL'] ?? 'http://localhost:3002' })
  .withDatabase({ url: process.env['DATABASE_URL'] ?? 'mysql://root:root@localhost:3307/shop' })
  .withBus({
    url: process.env['BROKER_URL'] ?? 'kafka://localhost:9095',
    topicPrefix: 'shop',
    // The exchange the bench services publish to, when the stack runs RabbitMQ.
    exchange: 'shop',
    clientId: 'inventory-ti',
  });

initSemantics({
  actors: { 'internal service': InternalService, 'warehouse operator': WarehouseOperator, visitor: Actors.Anonymous },
  infra,
});
