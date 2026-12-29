import { Given, Then, When, within } from '@semantic-cucumber/cucumber';

import { KeptPage } from '../semantics/pages/kept.page';
import { benchCookies, benchDatabase, tabStorage } from '../semantics/systems/kept';

Given.Fact('the tab keeps the draft {draft:string}').applyIn(tabStorage, (storage, { draft }) => storage.keys.draft.write(draft));
Given.Fact('the browser keeps the theme {theme:string} in a cookie').applyIn(benchCookies, (cookies, { theme }) => cookies.keys.theme.write(theme));
Given.Fact('the browser database keeps the note {text:string}').applyIn(benchDatabase, (database, { text }) =>
  database.stores.notes.write([{ id: 'n1', text }]),
);

When.ActorInteractsWithUI('{actor} opens the kept page', ({ actor }) => actor.open(KeptPage));
When.ActorInteractsWithUI('{actor} keeps their work', async ({ actor }) => {
  await actor.open(KeptPage);
  await actor.click(KeptPage.keep);
});

Then.Fact('the page shows the draft {draft:string}').shown(KeptPage.draft, within('5s'), (shown, { draft }) => shown.should.contain({ text: draft }));
Then.Fact('the page shows the theme {theme:string}').shown(KeptPage.theme, within('5s'), (shown, { theme }) => shown.should.contain({ text: theme }));
Then.Fact('the page shows the note {text:string}').shown(KeptPage.notes, within('5s'), (shown, { text }) => shown.should.contain({ text }));

Then.Fact('the tab now keeps the draft {draft:string}').holdsIn(tabStorage.keys.draft, within('5s'), (kept, { draft }) => kept.should.equal(draft));
Then.Fact('the browser now keeps the theme {theme:string} in a cookie').holdsIn(benchCookies.keys.theme, within('5s'), (kept, { theme }) =>
  kept.should.equal(theme),
);
Then.Fact('the browser database now keeps the note {text:string}').holdsIn(benchDatabase.stores.notes, within('5s'), (notes, { text }) =>
  notes.should.contain({ text }),
);
