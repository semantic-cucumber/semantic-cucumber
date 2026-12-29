import { Given, Then, When, within } from '@semantic-cucumber/cucumber';
import { Actors } from '@semantic-cucumber/cucumber/front';

import { SessionPage } from '../semantics/pages/session.page';

Given.Actor('{actorName} is a {actorType}', ({ actorName: name, actorType: type }) => Actors.create(name, type));

When.ActorInteractsWithUI('{actor} asks the page who is signed in', async ({ actor }) => {
  await actor.open(SessionPage);
  await actor.click(SessionPage.whoAmI);
});

// No navigation of its own: the click lands on the page the sign-in left.
When.ActorInteractsWithUI('{actor} asks who is signed in on the page she is on', async ({ actor }) => {
  await actor.click(SessionPage.whoAmI);
});

// The first click signs her in: a refusal expected is looked for before the sign-in, which alone would stop the act
// before it. The second click asks for what the page shows to nobody.
When.ActorInteractsWithUI('{actor} asks who is signed in, then for the admin tools, on the page she is on', async ({ actor }) => {
  await actor.click(SessionPage.whoAmI);
  await actor.click(SessionPage.adminTools);
});

// The act opens the page and acts on it, so that its arrival is seen, then asks for the button: the button is refused, not the page.
When.ActorInteractsWithUI('{actor} opens the page of the session, asks who is signed in, then for the admin tools', async ({ actor }) => {
  await actor.open(SessionPage);
  await actor.click(SessionPage.whoAmI);
  await actor.click(SessionPage.adminTools);
});

// Declared before the button on purpose: the act must stop on the button whatever the order of the declarations.
Then.UI.AccessDenied('the page still names the member').notifiedBy(SessionPage.identity);
Then.UI.AccessDenied('the admin tools are refused').hides(SessionPage.adminTools);
Then.UI.AccessDenied('the refusal leaves the page naming {name:string}').notifiedBy(SessionPage.identity, within('5s'), (shown, { name }) =>
  shown.should.contain({ text: name }),
);

// The page must then read nothing the scenario before left in the tab.
Given.ActorSignedOut('{actor} is signed out');

Then.Fact('the page says {name:string}').shown(SessionPage.identity, within('5s'), (shown, { name }) =>
  shown.should.contain({ text: name }),
);

Given.ActorHasProperty('{actor} speaks {language:string} from {timezone:string}', {
  name: 'language and time zone',
  establish: (actor, { language, timezone }) => actor.useLocale({ language, timezone }),
});

When.ActorInteractsWithUI('{actor} asks the page where its visitor is from', async ({ actor }) => {
  await actor.open(SessionPage);
  await actor.click(SessionPage.whereFrom);
});

Then.Fact('the page hears {language:string} from {timezone:string}').shown(SessionPage.locale, within('5s'), (shown, { language, timezone }) =>
  shown.should.contain({ text: `${language} ${timezone} ${language}` }),
);
