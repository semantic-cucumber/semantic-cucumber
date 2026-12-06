import { Given, Then } from '@semantic-cucumber/cucumber';

import { catalog } from '../semantics/systems/catalog';
import { inventory } from '../semantics/systems/inventory';
import { shopDb } from '../semantics/systems/shop.db';

// The catalogue answers prices in cents.
Given.Fact('the catalog sells {sku:string} at {price:float}').applyIn(catalog.readProduct, (readProduct, { sku, price }) =>
  readProduct.whenParams({ sku }).succeeds({ sku, price: Math.round(price * 100) }),
);

Given.Fact('inventory can reserve the stock').applyIn(inventory.reserveStock, (reserveStock) =>
  reserveStock.succeeds({ outcome: 'RESERVED' }),
);

Then.Fact('an order of {quantity:int} {sku:string} is recorded as {status:string}')
  .createdIn(
    shopDb.tables.orders,
    (created, { quantity, sku, status }) => created.should.contain({ sku, quantity, status }),
  );

Then.Fact('inventory is asked to reserve {quantity:int} {sku:string}').requested(inventory.reserveStock, (calls, { quantity, sku }) =>
  calls.should.contain({ body: { quantity, sku } }),
);
