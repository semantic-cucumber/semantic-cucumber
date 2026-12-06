import { describe, expect, it } from 'vitest';

import { parseReservationRequest, reserveStock, type InventoryEvent } from '../../src/reserve-stock.ts';

class InMemoryStock {
  constructor(private readonly units: Map<string, number>) {}

  async tryTake(sku: string, quantity: number): Promise<boolean> {
    const available = this.units.get(sku) ?? 0;
    if (available < quantity) return false;
    this.units.set(sku, available - quantity);
    return true;
  }

  async available(sku: string): Promise<number> {
    return this.units.get(sku) ?? 0;
  }

  async putBack(sku: string, quantity: number): Promise<void> {
    this.units.set(sku, (this.units.get(sku) ?? 0) + quantity);
  }
}

class RecordingPublisher {
  readonly published: InventoryEvent[] = [];

  async publish(event: InventoryEvent): Promise<void> {
    this.published.push(event);
  }
}

const request = { orderId: 'o-1', customer: 'alice@demo-shop.test', sku: 'mug-blue', quantity: 2 };

describe('reserving stock for an order', () => {
  it('takes the units and announces the order is confirmed when enough are available', async () => {
    const units = new Map([['mug-blue', 5]]);
    const events = new RecordingPublisher();

    const outcome = await reserveStock(request, { stock: new InMemoryStock(units), events });

    expect(outcome).toBe('RESERVED');
    expect(units.get('mug-blue')).toBe(3);
    expect(events.published).toEqual([
      { type: 'OrderConfirmed', payload: { orderId: 'o-1', customer: 'alice@demo-shop.test', sku: 'mug-blue', quantity: 2 } },
    ]);
  });

  it('keeps the stock untouched and announces a shortage when too few units are available', async () => {
    const units = new Map([['mug-blue', 1]]);
    const events = new RecordingPublisher();

    const outcome = await reserveStock(request, { stock: new InMemoryStock(units), events });

    expect(outcome).toBe('SHORTAGE');
    expect(units.get('mug-blue')).toBe(1);
    expect(events.published).toEqual([
      {
        type: 'StockShortage',
        payload: { orderId: 'o-1', customer: 'alice@demo-shop.test', sku: 'mug-blue', requested: 2, available: 1 },
      },
    ]);
  });

  it('treats an unknown sku as out of stock', async () => {
    const events = new RecordingPublisher();

    const outcome = await reserveStock(request, { stock: new InMemoryStock(new Map()), events });

    expect(outcome).toBe('SHORTAGE');
    expect(events.published[0]?.payload).toMatchObject({ available: 0 });
  });
});

describe('reading a reservation request', () => {
  it('accepts an order id, a customer, a sku and a positive quantity', () => {
    expect(parseReservationRequest(request)).toEqual({ request });
  });

  it.each([
    ['a missing body', undefined],
    ['a missing order id', { ...request, orderId: '' }],
    ['a missing customer', { ...request, customer: undefined }],
    ['a negative quantity', { ...request, quantity: -1 }],
  ])('rejects %s', (_label, body) => {
    expect(parseReservationRequest(body)).toHaveProperty('error');
  });
});
