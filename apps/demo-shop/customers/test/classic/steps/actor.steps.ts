import { Given } from '@cucumber/cucumber';

import type { CustomersWorld } from '../support/customers-world';

Given('{word} is a customer', function (this: CustomersWorld, name: string) {
  this.introduce(name, 'customer');
});

Given('{word} is a support agent', function (this: CustomersWorld, name: string) {
  this.introduce(name, 'support agent');
});

Given('{word} is not signed in', function (this: CustomersWorld, name: string) {
  this.signOut(name);
});

Given(/^(?:an |the )?internal service is allowed to read addresses$/, function (this: CustomersWorld) {
  this.grantInternalService('read-addresses');
});
