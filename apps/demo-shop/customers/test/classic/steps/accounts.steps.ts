import assert from 'node:assert/strict';

import { Given, Then, When } from '@cucumber/cucumber';

import { verifyToken } from '../../../../shared/src/tokens.ts';
import { customerEmail, customerIdOf } from '../support/actors';
import type { CustomersWorld } from '../support/customers-world';
import { environment } from '../support/environment';
import { testInfrastructure } from '../support/test-infrastructure';
import { waitUntil } from '../support/wait-until';
import { ACTOR, phrase, QUOTED } from './patterns';

// Long enough for an event published before the answer to reach the suite's consumer.
const QUIET_PERIOD_MILLISECONDS = 500;

function bodyOf(world: CustomersWorld): Record<string, unknown> {
  return world.response().body as Record<string, unknown>;
}

Given('{word} has an account with the password {string}', async (name: string, password: string) => {
  await testInfrastructure().database.hasAccount(customerIdOf(name), customerEmail(name), name, password);
});

Given('the account of {word} was deleted', async (name: string) => {
  await testInfrastructure().database.hasDeletedAccount(customerIdOf(name));
});

Given('{word} failed to sign in five times in a row', async (name: string) => {
  await testInfrastructure().database.lock(customerIdOf(name));
});

Given('{word} has the default address {string} in {string}', async (name: string, addressId: string, city: string) => {
  await testInfrastructure().database.hasAddress(addressId, customerIdOf(name), city, 'DEFAULT');
});

Given('{word} has another address {string} in {string}', async (name: string, addressId: string, city: string) => {
  await testInfrastructure().database.hasAddress(addressId, customerIdOf(name), city, 'OTHER');
});

When(
  phrase(`${ACTOR} signs up as ${QUOTED} named ${QUOTED} with the password ${QUOTED}`),
  async function (this: CustomersWorld, actor: string, email: string, name: string, password: string) {
    await this.requestAs(actor, 'POST', '/customers', { email, name, password });
  },
);

When('{word} signs in with the password {string}', async function (this: CustomersWorld, name: string, password: string) {
  await this.requestAs(name, 'POST', '/sessions', { email: customerEmail(name), password });
});

When(phrase(`${ACTOR} reads the account details`), async function (this: CustomersWorld, actor: string) {
  await this.requestAs(actor, 'GET', '/customers/me');
});

When(
  phrase(`${ACTOR} adds the delivery address ${QUOTED}, ${QUOTED} ${QUOTED}`),
  async function (this: CustomersWorld, actor: string, line: string, postalCode: string, city: string) {
    await this.requestAs(actor, 'POST', '/customers/me/addresses', { line, postalCode, city });
  },
);

When(phrase(`${ACTOR} makes ${QUOTED} the default address`), async function (this: CustomersWorld, actor: string, addressId: string) {
  await this.requestAs(actor, 'POST', `/customers/me/addresses/${addressId}/default`);
});

When(phrase(`${ACTOR} deletes the account`), async function (this: CustomersWorld, actor: string) {
  await this.requestAs(actor, 'DELETE', '/customers/me');
});

When(phrase(`${ACTOR} reads the account of ([A-Z][a-z]+)`), async function (this: CustomersWorld, actor: string, owner: string) {
  await this.requestAs(actor, 'GET', `/customers/${customerIdOf(owner)}`);
});

When(phrase(`${ACTOR} reads the default address of ([A-Z][a-z]+)`), async function (this: CustomersWorld, actor: string, owner: string) {
  await this.requestAs(actor, 'GET', `/delivery-addresses/${encodeURIComponent(customerEmail(owner))}`);
});

Then(phrase(`${ACTOR} receives (\\d+)`), function (this: CustomersWorld, _actor: string, status: string) {
  assert.equal(this.response().status, Number(status), `Body: ${JSON.stringify(this.response().body)}`);
});

Then('{word} is given a token', function (this: CustomersWorld, name: string) {
  const claims = verifyToken(String(bodyOf(this)['token']), environment.authSecret);
  assert.deepStrictEqual([claims?.kind, claims?.sub], ['customer', customerEmail(name)]);
});

Then('{word} is shown the name {string}', function (this: CustomersWorld, _name: string, name: string) {
  assert.equal(bodyOf(this)['name'], name);
});

Then('{word} is shown the e-mail {string}', function (this: CustomersWorld, _name: string, email: string) {
  assert.equal(bodyOf(this)['email'], email);
});

Then(phrase(`${ACTOR} is given an address in ${QUOTED}`), function (this: CustomersWorld, _actor: string, city: string) {
  assert.equal(bodyOf(this)['city'], city);
});

Then('an account is created for {string} named {string}', async function (this: CustomersWorld, email: string, name: string) {
  const existingIds = new Set(this.rowsBeforeRequest().customers.map((customer) => customer.id));
  const created = (await this.readRows()).customers.filter((customer) => !existingIds.has(customer.id));
  assert.ok(
    created.some((customer) => customer.email === email && customer.name === name && customer.status === 'ACTIVE'),
    `No active account for ${email} named ${name} among ${JSON.stringify(created)}`,
  );
});

Then('no account is created', async function (this: CustomersWorld) {
  const existingIds = new Set(this.rowsBeforeRequest().customers.map((customer) => customer.id));
  assert.deepStrictEqual((await this.readRows()).customers.filter((customer) => !existingIds.has(customer.id)), []);
});

Then('no account is changed', async function (this: CustomersWorld) {
  assert.deepStrictEqual((await this.readRows()).customers, this.rowsBeforeRequest().customers);
});

Then('the account of {word} is anonymized', async function (this: CustomersWorld, name: string) {
  const id = customerIdOf(name);
  const before = this.rowsBeforeRequest().customers.find((customer) => customer.id === id);
  const after = (await this.readRows()).customers.find((customer) => customer.id === id);
  assert.equal(before?.email, customerEmail(name));
  assert.deepStrictEqual([after?.email, after?.name, after?.status], [`deleted-${id}@anonymized.invalid`, 'Deleted customer', 'DELETED']);
});

Then(
  'the address {string} in {string} is recorded as the default one of {word}',
  async function (this: CustomersWorld, line: string, city: string, name: string) {
    const existingIds = new Set(this.rowsBeforeRequest().addresses.map((address) => address.id));
    const created = (await this.readRows()).addresses.filter((address) => !existingIds.has(address.id));
    assert.ok(
      created.some((address) => address.line === line && address.city === city && address.customer_id === customerIdOf(name) && address.preference === 'DEFAULT'),
      `No default address ${line} in ${city} among ${JSON.stringify(created)}`,
    );
  },
);

Then('no address is recorded', async function (this: CustomersWorld) {
  const existingIds = new Set(this.rowsBeforeRequest().addresses.map((address) => address.id));
  assert.deepStrictEqual((await this.readRows()).addresses.filter((address) => !existingIds.has(address.id)), []);
});

Then('the default address of {word} moves from {string} to {string}', async function (this: CustomersWorld, _name: string, from: string, to: string) {
  const preferenceOf = (addresses: { id: string; preference: string }[], id: string) => addresses.find((address) => address.id === id)?.preference;
  const before = this.rowsBeforeRequest().addresses;
  const after = (await this.readRows()).addresses;
  assert.deepStrictEqual(
    [preferenceOf(before, from), preferenceOf(after, from), preferenceOf(before, to), preferenceOf(after, to)],
    ['DEFAULT', 'OTHER', 'OTHER', 'DEFAULT'],
  );
});

Then('the addresses of {word} are removed', async function (this: CustomersWorld, name: string) {
  const customerId = customerIdOf(name);
  const remainingIds = new Set((await this.readRows()).addresses.map((address) => address.id));
  const removed = this.rowsBeforeRequest().addresses.filter((address) => !remainingIds.has(address.id));
  assert.ok(removed.some((address) => address.customer_id === customerId), `No address of ${customerId} was removed.`);
});

// customers publishes before answering, but the suite's consumer receives the message a little later.
Then('customers announces that {string} registered', async (email: string) => {
  const { customerEvents } = testInfrastructure();
  await waitUntil(
    () => customerEvents.received.some((event) => event.type === 'CustomerRegistered' && event.payload['email'] === email),
    `customers announces that ${email} registered`,
  );
});

Then('customers announces nothing', async () => {
  await new Promise((resolve) => setTimeout(resolve, QUIET_PERIOD_MILLISECONDS));
  assert.deepStrictEqual(testInfrastructure().customerEvents.received, []);
});
