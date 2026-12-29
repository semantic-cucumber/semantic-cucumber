import { Then, When, within } from '@semantic-cucumber/cucumber';

import { ClubEventsPage, ClubProfilePage, LetterPage, LockersPage, StoragePage } from '../semantics/pages/club.page';
import { Layout } from '../semantics/pages/frame.page';

When.ActorInteractsWithUI('{actor} signs out from the tab of the events and opens her profile', async ({ actor }) => {
  await actor.open(ClubEventsPage);
  await actor.click(ClubEventsPage.signOut);
  await actor.open(ClubProfilePage);
});

When.ActorInteractsWithUI('{actor} answers the first letter', async ({ actor }) => {
  await actor.open(LetterPage, { letterId: '42' });
  await actor.click(LetterPage.answer);
});

Then.Fact('the club shows the profile').shown(ClubProfilePage.heading, within('5s'), (shown) => shown.should.contain({ text: 'Profile' }));

Then.Fact('the letter shown is the first one').shown(LetterPage.title, within('5s'), (shown) => shown.should.contain({ text: 'The first letter' }));

When.ActorInteractsWithUI('{actor} opens a locker after seeing each box, then goes through the storage to the depot', async ({ actor }) => {
  await actor.open(LockersPage, {}, { query: { box: '1' } });
  await actor.open(LockersPage, {}, { query: { box: '2' } });
  await actor.click(LockersPage.openLocker);
  await actor.open(StoragePage);
  await actor.click(StoragePage.toTheDepot);
});

Then.Fact('the depot thanks the member').shown(Layout.thanks, within('5s'), (shown) => shown.should.contain({ text: 'Thank you' }));
