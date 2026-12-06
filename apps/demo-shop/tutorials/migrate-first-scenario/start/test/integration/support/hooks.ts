import { AfterAll, Before } from '@cucumber/cucumber';

import { closeDatabase, deleteAllOrders } from './database';
import { loadMappingFiles, resetWireMock } from './wiremock';

Before(async function () {
  await deleteAllOrders();
  await resetWireMock();
  await loadMappingFiles();
});

AfterAll(async function () {
  await closeDatabase();
});
