import { Then, When, within } from '@semantic-cucumber/cucumber';

import { ArchivePage } from '../semantics/pages/archive.page';
import { readTheArchive } from '../semantics/use-cases';

When.ActorPerforms('{actor} reads the archived notes', ({ actor }) => actor.performs(readTheArchive));

Then.Fact('the archive lists {text:string}').shown(ArchivePage.archived, within('5s'), (shown, { text }) =>
  shown.should.contain({ text }),
);
