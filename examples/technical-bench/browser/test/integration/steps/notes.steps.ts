import { Then, When, within } from '@semantic-cucumber/cucumber';

import { NotesPage } from '../semantics/pages/notes.page';
import { saveNotes } from '../semantics/use-cases';

When.ActorPerforms('{actor} saves her notes through the page', ({ actor }) => actor.performs(saveNotes));

When.ActorPerforms('{actor} saves her notes', async ({ actor }) => {
  await actor.open(NotesPage);
  await actor.click(NotesPage.save);
});

When.ActorPerforms('{actor} saves her notes on a slow page', async ({ actor }) => {
  await actor.open(NotesPage, {}, { query: { slow: 1 } });
  await actor.click(NotesPage.save);
});

Then.Fact('the notes are no longer said unsaved').disappears(NotesPage.unsaved, within('5s'));

Then.Fact('a toast reads {text:string}').appears(NotesPage.toasts, within('5s'), (toasts, { text }) =>
  toasts.should.contain({ text }),
);
