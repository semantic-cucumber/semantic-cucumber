import { Given, Then, When } from '@semantic-cucumber/cucumber';

import { replaceNotice } from '../semantics/domains/http/use-cases';
import { catalog } from '../semantics/systems/catalog';

Given.Fact('the catalog accepts to withdraw a notice').applyIn(catalog.withdrawNotice, (withdrawNotice) => withdrawNotice.succeedsWith(200));

When.ActorPerforms('{actor} posts the notice {text:string} as the first one', ({ actor, text }) => actor.performs(replaceNotice, { text }));

When.ActorPerforms('{actor} posts the notice {text:string} in place of {previous:string}', ({ actor, text, previous }) => actor.performs(replaceNotice, { text, previous }));

Then.Fact('the catalog withdraws the notice {text:string}').requested(catalog.withdrawNotice, (calls, { text }) => calls.should.contain({ params: { text } }));
