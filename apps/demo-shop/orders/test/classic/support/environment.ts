import { AfterAll, Before, BeforeAll, setDefaultTimeout } from '@cucumber/cucumber';

import { EventListener } from './broker/event-listener.ts';
import { OrderDatabase } from './database/order-database.ts';
import { Partners } from './partners/partners.ts';
import { WireMockClient } from './partners/wiremock-client.ts';

// Defaults point at the host ports of docker-compose.yml.
export const config = {
  ordersUrl: process.env['ORDERS_URL'] ?? 'http://localhost:3001',
  wireMockUrl: process.env['WIREMOCK_URL'] ?? 'http://localhost:9091',
  databaseUrl: process.env['TEST_DATABASE_URL'] ?? 'mysql://root:root@localhost:3307/shop',
  kafkaBrokers: (process.env['TEST_KAFKA_BROKERS'] ?? 'localhost:9095').split(','),
  // The same secret as the stack's x-auth-secret: tokens signed here must verify in the service.
  authSecret: process.env['AUTH_SECRET'] ?? 'demo-shop-secret',
  ordersTopic: 'shop.orders',
} as const;

/** The connections to the running stack, opened once per run and shared by every scenario. */
export interface TestEnvironment {
  readonly database: OrderDatabase;
  readonly partners: Partners;
  readonly events: EventListener;
}

let current: TestEnvironment | undefined;

export function environment(): TestEnvironment {
  if (current === undefined) throw new Error('The test environment is not open: BeforeAll did not run.');
  return current;
}

setDefaultTimeout(15_000);

BeforeAll({ timeout: 60_000 }, async function () {
  const events = new EventListener(config.kafkaBrokers, config.ordersTopic);
  await events.start();
  current = {
    database: new OrderDatabase(config.databaseUrl),
    partners: new Partners(new WireMockClient(config.wireMockUrl)),
    events,
  };
});

// Every scenario starts from empty tables, no stub and no recorded call or event: none depends on another.
Before(async function () {
  const { database, partners, events } = environment();
  await Promise.all([database.clear(), partners.reset()]);
  events.forget();
});

AfterAll(async function () {
  if (current === undefined) return;
  await Promise.allSettled([current.events.stop(), current.database.close()]);
  current = undefined;
});
