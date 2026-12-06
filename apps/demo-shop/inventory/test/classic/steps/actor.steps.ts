import { Given } from '@cucumber/cucumber';

import type { InventoryWorld } from '../support/inventory-world';

Given('{word} is a warehouse operator', function (this: InventoryWorld, name: string) {
  this.introduceWarehouseOperator(name);
});

Given(/^(?:an |the )?internal service is allowed to reserve stock$/, function (this: InventoryWorld) {
  this.grantInternalService('reserve');
});

Given(/^(?:an |the )?internal service presents no credentials$/, function (this: InventoryWorld) {
  this.signOutInternalService();
});
