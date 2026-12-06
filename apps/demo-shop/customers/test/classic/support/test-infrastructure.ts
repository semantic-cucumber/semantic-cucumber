import { BusListener } from './bus-listener';
import { CustomersDatabase } from './customers-database';
import { environment } from './environment';

export type CustomerEvent = { type: string; payload: Record<string, unknown> };

/** What every scenario shares, opened once for the run. */
export type TestInfrastructure = { database: CustomersDatabase; customerEvents: BusListener<CustomerEvent> };

let infrastructure: TestInfrastructure | undefined;

export async function openTestInfrastructure(): Promise<void> {
  const customerEvents = new BusListener<CustomerEvent>(environment.kafkaBrokers, environment.customersTopic);
  await customerEvents.start();
  infrastructure = { database: new CustomersDatabase(environment.databaseUrl), customerEvents };
}

export function testInfrastructure(): TestInfrastructure {
  if (infrastructure === undefined) throw new Error('The test infrastructure is not open: BeforeAll did not run.');
  return infrastructure;
}

export async function closeTestInfrastructure(): Promise<void> {
  await infrastructure?.customerEvents.stop();
  await infrastructure?.database.close();
}
