import { Actors, initSemantics } from '@semantic-cucumber/cucumber';
import { front } from '@semantic-cucumber/playwright';

import { DeskPage } from './pages/desk.page.ts';

// Recorded under semantic-cucumber run only, which sets REPLAY: the replay is what the cell checks in the report.
const infra = front({ baseUrl: 'http://localhost:4720', replay: process.env['REPLAY'] === 'true' });

initSemantics({
  actors: { visitor: Actors.Anonymous },
  pages: [DeskPage],
  infra,
});
