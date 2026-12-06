import { Given, Then, within } from '@semantic-cucumber/cucumber';
import { ProductPage } from '../semantics/pages/product.page';

// A Wednesday: the promise does not depend on the day, only on the hour, in the customer's own time.
Given.BrowserIs('it is {time:string} for the customer', ({ time }) => ({ clock: `2026-11-04T${time}:00` }));

Then.Fact('the product page promises {promise:string}').shown(ProductPage.deliveryPromise, within('5s'), (shown, { promise }) =>
  shown.should.contain({ text: promise }),
);
