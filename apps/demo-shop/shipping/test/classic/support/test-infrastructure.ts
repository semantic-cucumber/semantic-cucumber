import { BusListener } from './bus-listener';
import { BusPublisher } from './bus-publisher';
import { environment } from './environment';
import { ShipmentsDatabase } from './shipments-database';
import { WireMock } from './wiremock';

export type ShippingEvent = { type: string; payload: Record<string, unknown> };

/** What every scenario shares, opened once for the run. */
export type TestInfrastructure = {
  database: ShipmentsDatabase;
  wireMock: WireMock;
  shippingEvents: BusListener<ShippingEvent>;
  publisher: BusPublisher;
};

let infrastructure: TestInfrastructure | undefined;

export async function openTestInfrastructure(): Promise<void> {
  const shippingEvents = new BusListener<ShippingEvent>(environment.kafkaBrokers, environment.shippingTopic);
  const publisher = new BusPublisher(environment.kafkaBrokers);
  await Promise.all([shippingEvents.start(), publisher.start()]);
  infrastructure = {
    database: new ShipmentsDatabase(environment.databaseUrl),
    wireMock: new WireMock(environment.wireMockUrl),
    shippingEvents,
    publisher,
  };
}

export function testInfrastructure(): TestInfrastructure {
  if (infrastructure === undefined) throw new Error('The test infrastructure is not open: BeforeAll did not run.');
  return infrastructure;
}

export async function closeTestInfrastructure(): Promise<void> {
  await infrastructure?.shippingEvents.stop();
  await infrastructure?.publisher.stop();
  await infrastructure?.database.close();
}
