import { fileURLToPath } from 'node:url';

import { initSemantics } from '@semantic-cucumber/cucumber';
import { back } from '@semantic-cucumber/system';

import { Client } from './actors/client.actor';
import { Newcomer } from './actors/newcomer.actor';
import { calibratorAvro } from './events/calibrator';

// The service listens on a port: calls go through the library's default transport, which is what this bench proves.
const infra = back({ baseUrl: process.env['BENCH_URL'] ?? 'http://localhost:3910' }).withBus({
  url: process.env['BROKER_URL'] ?? 'kafka://localhost:9196',
  topicPrefix: 'bench',
  clientId: 'technical-bench-ti',
  messageFactories: { calibrator: calibratorAvro },
})
  .withPush('sse', { url: process.env['LIVE_URL'] ?? 'http://localhost:3910/live?api_key=bench-key' })
  .withApi({
    baseUrl: process.env['PARTNERS_URL'] ?? 'http://localhost:9197',
    baseline: { mappings: fileURLToPath(new URL('../mapping', import.meta.url)) },
  });

initSemantics({
  actors: { client: Client, newcomer: Newcomer },
  infra,
});
