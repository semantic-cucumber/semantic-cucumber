import { initSemantics } from '@semantic-cucumber/cucumber';
import { front } from '@semantic-cucumber/playwright';

import { Visitor } from './actors/visitor.actor';
import { DonePage } from './pages/done.page';
import { LateShelfPage } from './pages/late-shelf.page';
import { ShelfPage } from './pages/shelf.page';

// Defaults match the host port of the bench's service in ../../../docker-compose.yml.
const infra = front({ baseUrl: process.env['BENCH_URL'] ?? 'http://localhost:3930', headless: process.env['HEADLESS'] !== 'false' });

initSemantics({
  actors: { visitor: Visitor },
  pages: [ShelfPage, LateShelfPage, DonePage],
  infra,
});
