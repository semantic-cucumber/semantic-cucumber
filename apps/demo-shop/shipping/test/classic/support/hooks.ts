import { AfterAll, Before, BeforeAll, setDefaultTimeout } from '@cucumber/cucumber';

import { closeTestInfrastructure, openTestInfrastructure, testInfrastructure } from './test-infrastructure';

// Above the 15 s a shipment may take to follow an event shipping consumes.
setDefaultTimeout(20_000);

// Joining a Kafka consumer group takes several seconds on a fresh broker.
BeforeAll({ timeout: 60_000 }, async () => {
  await openTestInfrastructure();
});

Before(async () => {
  const { database, wireMock, shippingEvents } = testInfrastructure();
  await Promise.all([database.deleteAllShipments(), wireMock.reset()]);
  shippingEvents.clear();
});

AfterAll(async () => {
  await closeTestInfrastructure();
});
