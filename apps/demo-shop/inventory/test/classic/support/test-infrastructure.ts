import { BusListener } from './bus-listener';
import { environment } from './environment';
import { StockDatabase } from './stock-database';

export type StockEvent = { type: string; payload: Record<string, unknown> };

/** What every scenario shares, opened once for the run. */
export type TestInfrastructure = { database: StockDatabase; stockEvents: BusListener<StockEvent> };

let infrastructure: TestInfrastructure | undefined;

export async function openTestInfrastructure(): Promise<void> {
  const stockEvents = new BusListener<StockEvent>(environment.kafkaBrokers, environment.inventoryTopic);
  await stockEvents.start();
  infrastructure = { database: new StockDatabase(environment.databaseUrl), stockEvents };
}

export function testInfrastructure(): TestInfrastructure {
  if (infrastructure === undefined) throw new Error('The test infrastructure is not open: BeforeAll did not run.');
  return infrastructure;
}

export async function closeTestInfrastructure(): Promise<void> {
  await infrastructure?.stockEvents.stop();
  await infrastructure?.database.close();
}
