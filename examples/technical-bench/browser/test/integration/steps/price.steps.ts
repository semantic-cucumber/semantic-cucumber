import { Then, When, within } from '@semantic-cucumber/cucumber';

import { PricePage } from '../semantics/pages/price.page';
import { refreshThePrice } from '../semantics/use-cases';

When.ActorPerforms('{actor} refreshes the price', ({ actor }) => actor.performs(refreshThePrice));

Then.Fact('the page shows the price {text:string}').shown(PricePage.price, within('5s'), (shown, { text }) => shown.should.contain({ text }));
