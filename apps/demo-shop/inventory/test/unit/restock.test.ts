import { describe, expect, it } from 'vitest';

import { parseRestockRequest, restock } from '../../src/restock.ts';
import { InMemoryStock, RecordingPublisher } from './in-memory-stock.ts';

describe('reading a restock', () => {
  it('takes units arrived, a day announced, or both', () => {
    expect(parseRestockRequest({ sku: 'mug-blue', quantity: 5 })).toEqual({ request: { sku: 'mug-blue', quantity: 5 } });
    expect(parseRestockRequest({ sku: 'mug-blue', expectedBack: '2026-11-02' })).toEqual({ request: { sku: 'mug-blue', expectedBack: '2026-11-02' } });
  });

  it.each([
    ['no product', { quantity: 5 }],
    ['neither units nor a day', { sku: 'mug-blue' }],
    ['no unit', { sku: 'mug-blue', quantity: 0 }],
    ['a day that is not one', { sku: 'mug-blue', expectedBack: '2026-02-30' }],
    ['a day written otherwise', { sku: 'mug-blue', expectedBack: '02/11/2026' }],
  ])('refuses %s', (_label, body) => {
    expect(parseRestockRequest(body)).toHaveProperty('error');
  });
});

describe('restocking', () => {
  it('announces a product back once units arrive where there were none, and forgets the day announced', async () => {
    const stock = new InMemoryStock([{ sku: 'mug-red', available: 0, expectedBack: '2026-11-02' }]);
    const events = new RecordingPublisher();

    expect(await restock({ sku: 'mug-red', quantity: 5 }, { stock, events })).toEqual({ sku: 'mug-red', available: 5 });
    expect(events.published).toEqual([{ type: 'StockReplenished', payload: { sku: 'mug-red', available: 5 } }]);
  });

  it('announces nothing when the product still had units', async () => {
    const events = new RecordingPublisher();
    await restock({ sku: 'mug-blue', quantity: 5 }, { stock: new InMemoryStock([{ sku: 'mug-blue', available: 2 }]), events });
    expect(events.published).toEqual([]);
  });

  it('records the day the next delivery comes, without announcing anything', async () => {
    const stock = new InMemoryStock([{ sku: 'mug-red', available: 0 }]);
    const events = new RecordingPublisher();

    expect(await restock({ sku: 'mug-red', expectedBack: '2026-11-02' }, { stock, events })).toEqual({ sku: 'mug-red', available: 0, expectedBack: '2026-11-02' });
    expect(events.published).toEqual([]);
  });

  it('knows no product inventory does not hold', async () => {
    expect(await restock({ sku: 'mug-none', quantity: 1 }, { stock: new InMemoryStock(), events: new RecordingPublisher() })).toBeUndefined();
  });
});
