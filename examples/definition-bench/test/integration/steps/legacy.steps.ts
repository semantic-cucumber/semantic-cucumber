import assert from 'node:assert/strict';

import { Given, Then, When } from '@semantic-cucumber/cucumber';

import { insertedItem, itemsWithId, journalEntries, postedToBench, type LegacyWorld } from '../support/legacy-store';

When('I post the item {string} named {string}', async function (this: LegacyWorld, id: string, name: string) {
  this.answer = await postedToBench('/items', { id, name });
  assert.equal(this.answer.status, 201);
});

When('I write {string} in the journal', async function (this: LegacyWorld, entry: string) {
  this.answer = await postedToBench('/journal', { entry });
  assert.equal(this.answer.status, 201);
});

Then('the item {string} called {string} is stored', async function (id: string, name: string) {
  assert.deepEqual(await itemsWithId(id), [{ id, name }]);
});

Then('the journal holds {string}', async function (entry: string) {
  assert.ok((await journalEntries()).includes(entry), `the journal holds ${JSON.stringify(await journalEntries())}`);
});

Then('the item {string} is filed under {string}', async function (id: string, name: string) {
  assert.deepEqual(await itemsWithId(id), [{ id, name }]);
});

Then('the bench returns the item {string}', function (this: LegacyWorld, id: string) {
  assert.equal(this.answer?.body['id'], id);
});

Given('the item {string} named {string} is known', async function (this: LegacyWorld, id: string, name: string) {
  await insertedItem(id, name);
  this.known = id;
});

Then('I recall the item {string}', function (this: LegacyWorld, id: string) {
  assert.equal(this.known, id);
});
