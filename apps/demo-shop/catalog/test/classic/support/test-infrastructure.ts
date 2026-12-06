import { BusListener } from './bus-listener';
import { CatalogDatabase } from './catalog-database';
import { environment } from './environment';
import { WireMock } from './wiremock';

export type CatalogEvent = { type: string; payload: Record<string, unknown> };

/** What every scenario shares, opened once for the run. */
export type TestInfrastructure = { database: CatalogDatabase; wireMock: WireMock; catalogEvents: BusListener<CatalogEvent> };

let infrastructure: TestInfrastructure | undefined;

export async function openTestInfrastructure(): Promise<void> {
  const catalogEvents = new BusListener<CatalogEvent>(environment.kafkaBrokers, environment.catalogTopic);
  await catalogEvents.start();
  infrastructure = {
    database: await CatalogDatabase.connect(environment.mongoUrl),
    wireMock: new WireMock(environment.wireMockUrl),
    catalogEvents,
  };
}

export function testInfrastructure(): TestInfrastructure {
  if (infrastructure === undefined) throw new Error('The test infrastructure is not open: BeforeAll did not run.');
  return infrastructure;
}

export async function closeTestInfrastructure(): Promise<void> {
  await infrastructure?.catalogEvents.stop();
  await infrastructure?.database.close();
}
