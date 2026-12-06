import { Given } from '@cucumber/cucumber';

import type { OrdersWorld } from '../support/world.ts';

Given('{actor} is a customer', function (this: OrdersWorld, name: string) {
  this.actors.registerCustomer(name);
});

Given('{actor} is a support agent', function (this: OrdersWorld, name: string) {
  this.actors.registerSupportAgent(name);
});

Given('{actor} is not signed in', function (this: OrdersWorld, name: string) {
  this.actors.signOut(name);
});
