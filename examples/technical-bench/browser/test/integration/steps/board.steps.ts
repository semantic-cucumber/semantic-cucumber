import { Then, When, within } from '@semantic-cucumber/cucumber';

import { BoardPage } from '../semantics/pages/board.page';

When.ActorInteractsWithUI('{actor} makes a text bold and goes to the next photos', async ({ actor }) => {
  await actor.open(BoardPage);
  await actor.click(BoardPage.bold);
  await actor.click(BoardPage.next);
});

Then.Fact('the board shows its title').shown(BoardPage.title, within('5s'), (shown) => shown.should.contain({ text: 'Board' }));
