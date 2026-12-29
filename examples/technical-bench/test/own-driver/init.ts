import { fileURLToPath } from 'node:url';

import { initSemantics } from '@semantic-cucumber/cucumber';
import { back } from '@semantic-cucumber/system';

import { Client } from '../integration/semantics/actors/client.actor';
import { Newcomer } from '../integration/semantics/actors/newcomer.actor';
import { LineStreamClient } from './line-stream-client';

initSemantics({
  actors: { client: Client, newcomer: Newcomer },
  infra: back({ baseUrl: process.env['BENCH_URL'] ?? 'http://localhost:3910' })
    .withExternalApis({
      mockUrl: process.env['PARTNERS_URL'] ?? 'http://localhost:9197',
      baseline: { mappings: fileURLToPath(new URL('../integration/mapping', import.meta.url)) },
    })
    .withPush(new LineStreamClient(process.env['LIVE_URL'] ?? 'http://localhost:3910/live?api_key=bench-key')),
});
