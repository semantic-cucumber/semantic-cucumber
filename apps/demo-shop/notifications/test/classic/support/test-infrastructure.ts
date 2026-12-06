import { BusPublisher } from './bus-publisher';
import { environment } from './environment';
import { LiveChannelListener } from './live-channel';
import { RedisCache } from './redis-cache';
import { WireMock } from './wiremock';

/** What every scenario shares, opened once for the run. */
export type TestInfrastructure = { cache: RedisCache; wireMock: WireMock; publisher: BusPublisher; liveChannel: LiveChannelListener };

export const NOTIFIED_KEYS = 'notified:*';
export const STOCK_ALERT_KEYS = 'stock-alert:*';

let infrastructure: TestInfrastructure | undefined;

export async function openTestInfrastructure(): Promise<void> {
  const publisher = new BusPublisher(environment.kafkaBrokers);
  const liveChannel = new LiveChannelListener(environment.liveUrl, environment.liveCustomer, environment.authSecret);
  await Promise.all([publisher.start(), liveChannel.open()]);
  infrastructure = { cache: await RedisCache.connect(environment.redisUrl), wireMock: new WireMock(environment.wireMockUrl), publisher, liveChannel };
}

export function testInfrastructure(): TestInfrastructure {
  if (infrastructure === undefined) throw new Error('The test infrastructure is not open: BeforeAll did not run.');
  return infrastructure;
}

export async function closeTestInfrastructure(): Promise<void> {
  infrastructure?.liveChannel.close();
  await infrastructure?.publisher.stop();
  await infrastructure?.cache.close();
}
