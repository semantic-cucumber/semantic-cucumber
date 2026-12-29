import { Then, When, within } from '@semantic-cucumber/cucumber';

import { NotesPage } from '../semantics/pages/notes.page';
import { saveNotes } from '../semantics/use-cases';

When.ActorPerforms('{actor} saves her notes through the page', ({ actor }) => actor.performs(saveNotes));

When.ActorInteractsWithUI('{actor} saves her notes', async ({ actor }) => {
  await actor.open(NotesPage);
  await actor.click(NotesPage.save);
});

When.ActorInteractsWithUI('{actor} saves her notes on a slow page', async ({ actor }) => {
  await actor.open(NotesPage, {}, { query: { slow: 1 } });
  await actor.click(NotesPage.save);
});

When.ActorInteractsWithUI('{actor} saves her notes in a full notebook', async ({ actor }) => {
  await actor.open(NotesPage, {}, { query: { full: 1 } });
  await actor.click(NotesPage.save);
});

// The toaster tells a success too: only reading what it says makes it a refusal.
Then.UI.BusinessRefusal('the save is refused, saying {reason:string}').notifiedBy(NotesPage.toasts, within('5s'), (toasts, { reason }) =>
  toasts.should.contain({ text: reason }),
);

Then.Fact('the notes are no longer said unsaved').disappears(NotesPage.unsaved, within('5s'));

Then.Fact('a toast reads {text:string}').appears(NotesPage.toasts, within('5s'), (toasts, { text }) =>
  toasts.should.contain({ text }),
);
