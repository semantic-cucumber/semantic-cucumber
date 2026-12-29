import { initSemantics } from '@semantic-cucumber/cucumber';
import { back } from '@semantic-cucumber/system';

import { Operator } from './actors/operator.actor';

// Defaults match the host ports of ../../../docker-compose.yml.
const infra = back({ baseUrl: process.env['BENCH_URL'] ?? 'http://localhost:3930' })
  .withDatabase({ url: process.env['DATABASE_URL'] ?? 'postgres://bench:bench@localhost:5439/bench' })
  .withDatabase('documents', { url: process.env['MONGO_URL'] ?? 'mongodb://localhost:27019/bench' })
  .withExternalApis({ mockUrl: process.env['PARTNERS_URL'] ?? 'http://localhost:9397' })
  .withBus({ url: process.env['BROKER_URL'] ?? 'kafka://localhost:9396', topicPrefix: 'bench', clientId: 'definition-bench-ti' })
  .withBus('rabbit', { url: process.env['RABBIT_URL'] ?? 'amqp://bench:bench@localhost:5679', exchange: 'bench' })
  .withPush('websocket', { url: process.env['BENCH_LIVE_URL'] ?? 'ws://localhost:3930/live' });

initSemantics({
  actors: { operator: Operator },
  infra,
});
