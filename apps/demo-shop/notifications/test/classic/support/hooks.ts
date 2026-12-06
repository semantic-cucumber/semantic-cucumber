import { AfterAll, Before, BeforeAll, setDefaultTimeout } from '@cucumber/cucumber';

import { MAIL_PROVIDER_MAPPING } from './mail-provider';
import { closeTestInfrastructure, NOTIFIED_KEYS, openTestInfrastructure, STOCK_ALERT_KEYS, testInfrastructure } from './test-infrastructure';

// Above the 15 s a mail may take to follow an event notifications consumes.
setDefaultTimeout(20_000);

BeforeAll({ timeout: 60_000 }, async () => {
  await openTestInfrastructure();
});

Before(async () => {
  const { cache, wireMock, liveChannel } = testInfrastructure();
  await Promise.all([cache.deleteMatching(NOTIFIED_KEYS), cache.deleteMatching(STOCK_ALERT_KEYS), wireMock.reset()]);
  liveChannel.clear();
  await wireMock.addMapping(MAIL_PROVIDER_MAPPING);
});

AfterAll(async () => {
  await closeTestInfrastructure();
});
