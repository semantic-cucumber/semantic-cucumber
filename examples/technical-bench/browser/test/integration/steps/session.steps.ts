import { createActor, Given, Then, When, within } from '@semantic-cucumber/cucumber';

import { SessionPage } from '../semantics/pages/session.page';

Given.Actor('{actorName} is a {actorType}', ({ actorName: name, actorType: type }) => createActor(name, type));

When.ActorPerforms('{actor} asks the page who is signed in', async ({ actor }) => {
  await actor.open(SessionPage);
  await actor.click(SessionPage.whoAmI);
});

// No navigation of its own: the click lands on the page the sign-in left.
When.ActorPerforms('{actor} asks who is signed in on the page she is on', async ({ actor }) => {
  await actor.click(SessionPage.whoAmI);
});

// The first click signs her in: a refusal expected is looked for before the sign-in, which alone would stop the act
// before it. The second click asks for what the page shows to nobody.
When.ActorPerforms('{actor} asks who is signed in, then for the admin tools, on the page she is on', async ({ actor }) => {
  await actor.click(SessionPage.whoAmI);
  await actor.click(SessionPage.adminTools);
});

// The act opens the page and acts on it, so that its arrival is seen, then asks for the button: the button is refused, not the page.
When.ActorPerforms('{actor} opens the page of the session, asks who is signed in, then for the admin tools', async ({ actor }) => {
  await actor.open(SessionPage);
  await actor.click(SessionPage.whoAmI);
  await actor.click(SessionPage.adminTools);
});

Then.UI.AccessDenied('the admin tools are refused').hides(SessionPage.adminTools);

// The page must then read nothing the scenario before left in the tab.
Given.ActorSignedOut('{actor} is signed out');

Then.Fact('the page says {name:string}').shown(SessionPage.identity, within('5s'), (shown, { name }) =>
  shown.should.contain({ text: name }),
);
