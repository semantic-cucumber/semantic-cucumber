import { Given, once, Then, within } from '@semantic-cucumber/cucumber';
import { CartPage } from '../semantics/pages/cart.page';

Given.BrowserIs('the customer has no network', { online: false });

Then.Fact('the cart says checking out waits for the network').shown(CartPage.offlineNotice, within('5s'), (shown) =>
  shown.should.contain({ text: 'You are offline: your cart is kept, checking out waits for the network.' }),
);
Then.Fact('the cart says nothing of the network').not.shown(CartPage.offlineNotice, once.shown(CartPage.checkOut));
Then.Fact('checking out is not offered').shown(CartPage.checkOut, within('5s'), (button) => button.should.beDisabled());
Then.Fact('checking out is offered').shown(CartPage.checkOut, within('5s'), (button) => button.should.beEnabled());
