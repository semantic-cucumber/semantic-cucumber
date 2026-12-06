import { Given } from '@semantic-cucumber/cucumber';

import { customerToken } from '../support/tokens';
import type { ShopWorld } from '../support/world';

Given('I am signed in as {string}', function (this: ShopWorld, email: string) {
  this.token = customerToken(email);
});

Given('I am not signed in', function (this: ShopWorld) {
  this.token = undefined;
});
