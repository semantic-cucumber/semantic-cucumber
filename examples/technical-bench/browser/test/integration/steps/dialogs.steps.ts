import { Then, When, within } from '@semantic-cucumber/cucumber';

import { DialogsPage } from '../semantics/pages/dialogs.page';

When.ActorInteractsWithUI('{actor} cancels the order in its dialog', async ({ actor }) => {
  await actor.open(DialogsPage);
  await actor.confirm(DialogsPage.cancelDialog);
});

Then.Fact('the page says the order is cancelled').shown(DialogsPage.outcome, within('5s'), (shown) => shown.should.contain({ text: 'Order cancelled' }));
