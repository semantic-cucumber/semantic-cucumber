import { initSemantics } from '@semantic-cucumber/cucumber';
import { Actors } from '@semantic-cucumber/cucumber/front';
import { front } from '@semantic-cucumber/system';

import { DeskPage } from './pages/desk.page.ts';

// Recorded under semantic-cucumber run only, which sets REPLAY: the replay is what the cell checks in the report.
const infra = front({ baseUrl: 'http://localhost:4720', replay: process.env['REPLAY'] === 'true' });

initSemantics({
  actors: { visitor: Actors.Anonymous },
  pages: [DeskPage],
  infra,
});
