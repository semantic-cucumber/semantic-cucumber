import { setWorldConstructor, World, type IWorldOptions } from '@cucumber/cucumber';

import { authorizationHeaderOf, type Actor } from './actors';
import { environment } from './environment';
import type { StockRow } from './stock-database';
import { testInfrastructure } from './test-infrastructure';

export type InventoryResponse = { status: number; body: unknown };

export class InventoryWorld extends World {
  // A scenario may name the internal service without introducing it: it then holds no right.
  private internalService: Actor & { kind: 'internal service' } = { kind: 'internal service', rights: [], signedIn: true };
  private readonly operators = new Map<string, Actor>();
  private lastResponse?: InventoryResponse;
  private stockBefore?: StockRow[];

  constructor(options: IWorldOptions) {
    super(options);
  }

  introduceWarehouseOperator(name: string): void {
    this.operators.set(name, { kind: 'warehouse operator', name });
  }

  grantInternalService(right: string): void {
    this.internalService.rights.push(right);
  }

  signOutInternalService(): void {
    this.internalService.signedIn = false;
  }

  actorNamed(name: string): Actor {
    if (name === 'internal service') return this.internalService;
    if (name === 'visitor') return { kind: 'visitor' };
    const operator = this.operators.get(name);
    if (operator === undefined) throw new Error(`${name} was never introduced by the scenario.`);
    return operator;
  }

  // The rows are read just before the request: what the scenario's Given wrote is not an effect of the When.
  async requestAs(name: string, method: string, path: string, body?: unknown): Promise<void> {
    this.stockBefore = await testInfrastructure().database.readStock();
    const response = await fetch(`${environment.inventoryUrl}${path}`, {
      method,
      headers: { 'Content-Type': 'application/json', ...authorizationHeaderOf(this.actorNamed(name)) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await response.text();
    this.lastResponse = { status: response.status, body: text === '' ? undefined : JSON.parse(text) };
  }

  response(): InventoryResponse {
    if (this.lastResponse === undefined) throw new Error('No request was sent to inventory.');
    return this.lastResponse;
  }

  stockBeforeRequest(): StockRow[] {
    if (this.stockBefore === undefined) throw new Error('No request was sent to inventory.');
    return this.stockBefore;
  }
}

setWorldConstructor(InventoryWorld);
