import { Then, When, within } from '@semantic-cucumber/cucumber';

import { FrontDeskPage, Layout, NewsletterPage } from '../semantics/pages/frame.page';

When.ActorInteractsWithUI('{actor} leaves an e-mail and subscribes to the newsletter', async ({ actor }) => {
  await actor.open(FrontDeskPage);
  await actor.fill(FrontDeskPage.email, 'ada@demo-shop.test');
  await actor.focus(FrontDeskPage.toTheNewsletter);
  await actor.press('Enter');
  await actor.waitFor(NewsletterPage.unsubscribe);
  await actor.click(NewsletterPage.subscribe);
  await actor.click(Layout.printReceipt);
});

Then.Fact('the shop thanks the subscriber').shown(Layout.thanks, within('5s'), (shown) => shown.should.contain({ text: 'Thank you' }));
