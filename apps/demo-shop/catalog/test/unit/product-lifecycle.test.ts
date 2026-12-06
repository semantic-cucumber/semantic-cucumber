import { describe, expect, it } from 'vitest';

import { putOnSale, withdraw } from '../../src/product-lifecycle.ts';
import { blueMug, InMemoryCatalog, RecordingPublisher } from './in-memory-catalog.ts';

describe("a product's life in the catalogue", () => {
  it('puts a draft on sale, where the catalogue shows it', async () => {
    const catalog = new InMemoryCatalog();
    await catalog.insert({ ...blueMug, status: 'DRAFT' });

    await putOnSale('mug-blue', catalog);

    expect(await catalog.onSaleIn('mugs')).toEqual([blueMug]);
  });

  it('withdraws a product without deleting it, and announces it', async () => {
    const catalog = new InMemoryCatalog();
    const events = new RecordingPublisher();
    await catalog.insert(blueMug);

    await withdraw('mug-blue', { products: catalog, events });

    expect(catalog.products.get('mug-blue')?.status).toBe('WITHDRAWN');
    expect(events.published).toEqual([{ type: 'ProductWithdrawn', payload: { sku: 'mug-blue' } }]);
  });

  it('changes nothing and announces nothing for an unknown product', async () => {
    const catalog = new InMemoryCatalog();
    const events = new RecordingPublisher();

    expect(await putOnSale('mug-none', catalog)).toBeUndefined();
    expect(await withdraw('mug-none', { products: catalog, events })).toBeUndefined();
    expect(events.published).toEqual([]);
  });
});
