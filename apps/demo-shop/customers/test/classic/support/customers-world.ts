import { setWorldConstructor, World, type IWorldOptions } from '@cucumber/cucumber';

import { authorizationHeaderOf, type Actor } from './actors';
import type { AddressRow, CustomerRow } from './customers-database';
import { environment } from './environment';
import { testInfrastructure } from './test-infrastructure';

export type CustomersResponse = { status: number; body: unknown };

type Rows = { customers: CustomerRow[]; addresses: AddressRow[] };

export class CustomersWorld extends World {
  private readonly actors = new Map<string, Actor>();
  // A scenario may name the internal service without introducing it: it then holds no right.
  private readonly internalService: Actor & { kind: 'internal service' } = { kind: 'internal service', rights: [] };
  private lastResponse?: CustomersResponse;
  private rowsBefore?: Rows;

  constructor(options: IWorldOptions) {
    super(options);
  }

  introduce(name: string, kind: 'customer' | 'support agent'): void {
    this.actors.set(name, kind === 'customer' ? { kind, name, signedIn: true } : { kind, name });
  }

  signOut(name: string): void {
    const actor = this.actorNamed(name);
    if (actor.kind !== 'customer') throw new Error(`${name} is not a customer.`);
    this.actors.set(name, { ...actor, signedIn: false });
  }

  grantInternalService(right: string): void {
    this.internalService.rights.push(right);
  }

  actorNamed(name: string): Actor {
    if (name === 'internal service') return this.internalService;
    if (name === 'visitor') return { kind: 'visitor' };
    const actor = this.actors.get(name);
    if (actor === undefined) throw new Error(`${name} was never introduced by the scenario.`);
    return actor;
  }

  // The rows are read just before the request: what the scenario's Given wrote is not an effect of the When.
  async requestAs(name: string, method: string, path: string, body?: unknown): Promise<void> {
    this.rowsBefore = await this.readRows();
    const response = await fetch(`${environment.customersUrl}${path}`, {
      method,
      headers: { 'Content-Type': 'application/json', ...authorizationHeaderOf(this.actorNamed(name)) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await response.text();
    this.lastResponse = { status: response.status, body: text === '' ? undefined : JSON.parse(text) };
  }

  response(): CustomersResponse {
    if (this.lastResponse === undefined) throw new Error('No request was sent to customers.');
    return this.lastResponse;
  }

  rowsBeforeRequest(): Rows {
    if (this.rowsBefore === undefined) throw new Error('No request was sent to customers.');
    return this.rowsBefore;
  }

  async readRows(): Promise<Rows> {
    const { database } = testInfrastructure();
    return { customers: await database.readCustomers(), addresses: await database.readAddresses() };
  }
}

setWorldConstructor(CustomersWorld);
