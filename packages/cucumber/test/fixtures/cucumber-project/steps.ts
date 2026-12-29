// Run by the real Cucumber binary from `end-to-end.integration.test.ts`; importing nothing from `@cucumber/cucumber`
// is the whole point of the test.
import { Given, Then, When } from '../../../src/index';

const orders = new Set<string>();

Given('an order named {string} exists', (name: string) => {
  orders.add(name);
});

When('the user deletes the order {string}', (name: string) => {
  orders.delete(name);
});

Then('the order {string} is no longer displayed', (name: string) => {
  if (orders.has(name)) throw new Error(`La commande « ${name} » est encore là.`);
});
