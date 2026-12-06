import type { Restocking } from '../../src/restock.ts';
import type { InventoryEvent, InventoryEventPublisher, StockStore } from '../../src/reserve-stock.ts';
import type { StockLevel, StockLevels } from '../../src/stock-levels.ts';

/** The stock's contract kept in memory, so the use cases are tested without a database. */
export class InMemoryStock implements StockStore, StockLevels, Restocking {
  readonly levels = new Map<string, StockLevel>();

  constructor(levels: readonly StockLevel[] = []) {
    for (const level of levels) this.levels.set(level.sku, level);
  }

  async tryTake(sku: string, quantity: number): Promise<boolean> {
    const level = this.levels.get(sku);
    if (level === undefined || level.available < quantity) return false;
    this.levels.set(sku, { ...level, available: level.available - quantity });
    return true;
  }

  async available(sku: string): Promise<number> {
    return this.levels.get(sku)?.available ?? 0;
  }

  async putBack(sku: string, quantity: number): Promise<void> {
    const level = this.levels.get(sku);
    if (level !== undefined) this.levels.set(sku, { ...level, available: level.available + quantity });
  }

  async levelsOf(skus: readonly string[]): Promise<StockLevel[]> {
    return [...skus].sort().flatMap((sku) => this.levels.get(sku) ?? []);
  }

  async receive(sku: string, quantity: number): Promise<number | undefined> {
    const level = this.levels.get(sku);
    if (level === undefined) return undefined;
    this.levels.set(sku, { sku, available: level.available + quantity });
    return level.available;
  }

  async expectBack(sku: string, day: string): Promise<boolean> {
    const level = this.levels.get(sku);
    if (level === undefined) return false;
    this.levels.set(sku, { ...level, expectedBack: day });
    return true;
  }

  async level(sku: string): Promise<StockLevel | undefined> {
    return this.levels.get(sku);
  }
}

export class RecordingPublisher implements InventoryEventPublisher {
  readonly published: InventoryEvent[] = [];

  async publish(event: InventoryEvent): Promise<void> {
    this.published.push(event);
  }
}
