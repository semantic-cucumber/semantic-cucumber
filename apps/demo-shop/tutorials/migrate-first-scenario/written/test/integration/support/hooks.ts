import { AfterAll, Before } from '@semantic-cucumber/cucumber';

import { closeDatabase, deleteAllOrders } from './database';
import { loadMappingFiles, resetWireMock } from './wiremock';

Before(async function () {
  await deleteAllOrders();
  await resetWireMock();
});

Before({ tags: 'not @semantic' }, async function () {
  await loadMappingFiles();
});

AfterAll(async function () {
  await closeDatabase();
});
