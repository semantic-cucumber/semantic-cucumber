import { Then, When, within } from '@semantic-cucumber/cucumber';

import { CrowdPage, DraftsPage, MisplacedPage, WidgetsPage } from '../semantics/pages/capture.page';

When.ActorInteractsWithUI('{actor} opens the notes', ({ actor }) => actor.open(MisplacedPage));

When.ActorInteractsWithUI('{actor} clicks the notice, the frame of the save button and the label of the box', async ({ actor }) => {
  await actor.open(DraftsPage);
  await actor.click(DraftsPage.notice);
  await actor.click(DraftsPage.saveFrame);
  await actor.click(DraftsPage.keepLabel);
  await actor.click(DraftsPage.rememberRow);
});

When.ActorInteractsWithUI('{actor} opens the crowd', ({ actor }) => actor.open(CrowdPage));

When.ActorInteractsWithUI('{actor} rates the shop five', async ({ actor }) => {
  await actor.open(WidgetsPage);
  await actor.click(WidgetsPage.rateFive);
});

Then.Fact('the notes are shown').shown(MisplacedPage.heading, within('5s'), (shown) => shown.should.contain({ text: 'Notes' }));
Then.Fact('the drafts are shown').shown(DraftsPage.heading, within('5s'), (shown) => shown.should.contain({ text: 'Drafts' }));
Then.Fact('the crowd is shown').shown(CrowdPage.heading, within('5s'), (shown) => shown.should.contain({ text: 'Crowd' }));
Then.Fact('the shop is rated five').shown(WidgetsPage.rated, within('5s'), (shown) => shown.should.contain({ text: 'Rated five' }));
