import { AfterAll, Before, BeforeAll, setDefaultTimeout } from '@cucumber/cucumber';

import { closeTestInfrastructure, openTestInfrastructure, testInfrastructure } from './test-infrastructure';

// Above the 10 s an announcement may take to reach the suite's consumer.
setDefaultTimeout(15_000);

// Joining a Kafka consumer group takes several seconds on a fresh broker.
BeforeAll({ timeout: 60_000 }, async () => {
  await openTestInfrastructure();
});

Before(async () => {
  const { database, wireMock, catalogEvents } = testInfrastructure();
  await Promise.all([database.deleteEverything(), wireMock.reset()]);
  catalogEvents.clear();
});

AfterAll(async () => {
  await closeTestInfrastructure();
});
