import { describe, expect, it } from 'vitest';

import { changePrice, parsePriceChange } from '../../src/pricing.ts';
import { blueMug, InMemoryCatalog, RecordingPublisher } from './in-memory-catalog.ts';

function dependencies() {
  const catalog = new InMemoryCatalog();
  return { catalog, deps: { products: catalog, history: catalog, events: new RecordingPublisher(), now: () => 42 } };
}

describe('reading a new price', () => {
  it('keeps a positive number of cents', () => {
    expect(parsePriceChange({ price: 1490 })).toEqual({ price: 1490 });
  });

  it.each([[{ price: 0 }], [{ price: -1 }], [{}], [undefined]])('refuses %j', (body) => {
    expect(parsePriceChange(body)).toHaveProperty('error');
  });
});

describe('changing a price', () => {
  it('changes the price, keeps the previous one in the history and announces the change', async () => {
    const { catalog, deps } = dependencies();
    await catalog.insert(blueMug);

    await changePrice('mug-blue', 1490, deps);

    expect(catalog.products.get('mug-blue')?.price).toBe(1490);
    expect(catalog.changes).toEqual([{ sku: 'mug-blue', price: 1490, previousPrice: 1290, changedAt: 42 }]);
    expect(deps.events.published).toEqual([{ type: 'PriceChanged', payload: { sku: 'mug-blue', price: 1490, previousPrice: 1290 } }]);
  });

  it('changes nothing for an unknown product', async () => {
    const { catalog, deps } = dependencies();

    expect(await changePrice('mug-none', 1490, deps)).toBeUndefined();
    expect(catalog.changes).toEqual([]);
    expect(deps.events.published).toEqual([]);
  });
});
