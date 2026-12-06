import { Given, Then, When, within } from '@semantic-cucumber/cucumber';
import { Layout } from '../semantics/pages/layout.page';
import { shopCookies } from '../semantics/storage';

Given.Fact('the delivery offer was closed on a previous visit').applyIn(shopCookies, (cookies) => cookies.keys.deliveryOffer.write('closed'));

When.ActorPerforms('the {actor} closes the delivery offer', ({ actor }) => actor.click(Layout.closeDeliveryOffer));

Then.Fact('the delivery offer is shown').shown(Layout.deliveryOffer, within('5s'));
Then.Fact('the delivery offer is not shown').not.shown(Layout.deliveryOffer, within('5s'));
Then.Fact('the browser remembers the delivery offer was closed').changedIn(shopCookies.keys.deliveryOffer, within('5s'), (offer) =>
  offer.should.equal('closed'),
);
