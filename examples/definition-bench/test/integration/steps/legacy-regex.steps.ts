import assert from 'node:assert/strict';

import { Then } from '@semantic-cucumber/cucumber';

import { itemsWithId } from '../support/legacy-store';

Then(/^the store keeps "([^"]*)" as "([^"]*)"$/, async function (id: string, name: string) {
  assert.deepEqual(await itemsWithId(id), [{ id, name }]);
});
