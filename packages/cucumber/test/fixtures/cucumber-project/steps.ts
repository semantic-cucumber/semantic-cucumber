// Run by the real Cucumber binary from `end-to-end.integration.test.ts`; importing nothing from `@cucumber/cucumber`
// is the whole point of the test.
import fs from 'node:fs';
import { AfterAll, Given, Then, When } from '../../../src/index';
import { catalogue } from '../../../src/runtime/diagnostics/diagnostics-state';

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

// The catalogue lives in the child process: written out so the test can read it.
AfterAll(() => {
  fs.writeFileSync(
    new URL('./catalogue.json', import.meta.url),
    JSON.stringify(catalogue.entries(), null, 2),
  );
});
