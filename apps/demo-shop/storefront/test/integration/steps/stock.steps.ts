import { askToBeToldWhenBack, cancelStockAlert } from '../semantics/domains/catalog/use-cases';
import { Given, Then, throughout, When, within } from '@semantic-cucumber/cucumber';
import { CatalogPage } from '../semantics/pages/catalog.page';
import { ProductPage } from '../semantics/pages/product.page';
import { inventory } from '../semantics/systems/inventory';
import { notifications } from '../semantics/systems/notifications';

Given.Fact('inventory has no {sku:string} left').applyIn(inventory.stockLevels, (stockLevels, { sku }) =>
  stockLevels.succeedsWith(200, [{ sku, available: 0 }]),
);
Given.Fact('inventory has no {sku:string} left, expected back on {date:string}').applyIn(inventory.stockLevels, (stockLevels, { sku, date }) =>
  stockLevels.succeedsWith(200, [{ sku, available: 0, expectedBack: date }]),
);
Given.Fact('inventory cannot tell the stock').applyIn(inventory.stockLevels, (stockLevels) => stockLevels.failsWith(503, { error: 'A partner is unavailable' }));

Given.Fact('notifications accepts the alert as {alertId:string}').applyIn(notifications.createStockAlert, (createStockAlert, { alertId }) =>
  createStockAlert.succeedsWith(201, { id: alertId }),
);
Given.Fact('notifications cannot take the alert').applyIn(notifications.createStockAlert, (createStockAlert) =>
  createStockAlert.failsWith(503, { error: 'A partner is unavailable' }),
);
Given.Fact('notifications accepts to cancel {alertId:string}').applyIn(notifications.cancelStockAlert, (cancelStockAlert, { alertId }) =>
  cancelStockAlert.whenParams({ alertId }).succeedsWith(204),
);

When.ActorPerforms('a/the {actor} asks to be told at {email:string} when {sku:string} is back', ({ actor, email, sku }) =>
  actor.performs(askToBeToldWhenBack, { sku, alert: { email } }),
);
When.ActorPerforms('the {customer} asks to be told when {sku:string} is back, with the deals of its category', ({ customer, sku }) =>
  customer.performs(askToBeToldWhenBack, { sku, alert: { categoryDeals: true } }),
);
When.ActorPerforms('a/the {actor} cancels the alert they set at {email:string} for {sku:string}', ({ actor, email, sku }) =>
  actor.performs(cancelStockAlert, { sku, alert: { email } }),
);

Then.Fact('the catalog shows {name:string} {stock:string}').shown(CatalogPage.availability, within('5s'), (rows, { name, stock }) =>
  rows.should.contain({ name, stock }),
);
Then.Fact('the product sheet says {text:string}').shown(ProductPage.stockState, within('5s'), (rows, { text }) => rows.should.contain({ text }));
Then.Fact('the product cannot be added to the cart').shown(ProductPage.addToCart, within('5s'), (button) => button.should.beDisabled());
Then.Fact('the product can be added to the cart').shown(ProductPage.addToCart, within('5s'), (button) => button.should.beEnabled());
Then.Fact('the alert is set for {email:string}').shown(ProductPage.alertSet, within('5s'), (rows, { email }) => rows.should.contain({ email }));
Then.Fact('the alert can be set again').shown(ProductPage.alertForm, within('5s'), (rows) =>
  rows.should.contain({ heading: "Notify me when it's back in stock" }),
);
Then.Fact('the alert is refused: {text:string}').shown(ProductPage.alertEmail, within('5s'), (field, { text }) => field.should.beInvalid(text));

Then.Fact('notifications received an alert for {sku:string} to {email:string}').requested(notifications.createStockAlert, within('5s'), (calls, { sku, email }) =>
  calls.should.contain({ body: { sku, email } }),
);
Then.Fact('notifications received the cancellation of {alertId:string}').requested(notifications.cancelStockAlert, within('5s'), (calls, { alertId }) =>
  calls.should.contain({ params: { alertId } }),
);

Then.Fact('notifications was asked for the deals of the category too').requested(notifications.createStockAlert, within('5s'), (calls) =>
  calls.should.contain({ body: { categoryDeals: true } }),
);
// The front calls after the click returns: a refused address must send nothing for a while, not just at first read.
Then.Fact('notifications received no alert').not.requested(notifications.createStockAlert, throughout('1s'));
