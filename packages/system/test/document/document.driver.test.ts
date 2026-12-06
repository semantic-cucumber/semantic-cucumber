import { describe, expect, it } from 'vitest';
import { DocumentDriver } from '../../src/document/document.driver';
import { mongodbClient, type MongoCollection, type MongoDb } from '../../src/document/mongo-client';
import type { DocumentClient } from '../../src/document/document-client';
import type { Row } from '../../src/sql/clients/sql-client';

function fakeClient(collections: Record<string, Row[]>) {
  const seen = {
    deletedFilters: [] as Record<string, unknown>[],
    findFilters: [] as Record<string, unknown>[],
    pipelines: [] as (readonly Record<string, unknown>[])[],
  };
  let closed = false;

  const matches = (doc: Row, filter: Record<string, unknown>): boolean =>
    Object.entries(filter).every(([column, value]) => doc[column] === value);

  const collection = (name: string): MongoCollection => {
    collections[name] ??= [];
    const documents = collections[name]!;

    return {
      find(filter) {
        seen.findFilters.push(filter);
        return { async toArray() { return documents.filter((doc) => matches(doc, filter)); } };
      },
      aggregate(pipeline) {
        seen.pipelines.push(pipeline);
        return { async toArray() { return [{ _id: null, n: documents.length, h: 99 }]; } };
      },
      async insertMany(docs) {
        documents.push(...(docs as Row[]));
        return {};
      },
      async deleteMany(filter) {
        seen.deletedFilters.push(filter);
        const kept = documents.filter((doc) => !matches(doc, filter));
        documents.length = 0;
        documents.push(...kept);
        return {};
      },
    };
  };

  // Borrowed, as a mongoose connection would be: the Mongo adapter runs on top of it.
  const db: MongoDb = { collection };
  const client: DocumentClient = { ...mongodbClient(db), async close() { closed = true; } };

  return { client, seen, wasClosed: () => closed };
}

describe('DocumentDriver on Mongo', () => {
  it('reads a collection filtered by equalities', async () => {
    const { client, seen } = fakeClient({
      product: [{ id: 'p1', owner: 'u1' }, { id: 'p2', owner: 'u2' }],
    });

    const rows = await new DocumentDriver(client).rows('product', { owner: 'u1' });

    expect(rows).toEqual([{ id: 'p1', owner: 'u1' }]);
    expect(seen.findFilters[0]).toEqual({ owner: 'u1' });
  });

  it('reads a whole collection without a condition', async () => {
    const { client } = fakeClient({ product: [{ id: 'p1' }, { id: 'p2' }] });

    const rows = await new DocumentDriver(client).rows('product');

    expect(rows).toHaveLength(2);
  });

  it('inserts a document from its named fields', async () => {
    const collections: Record<string, Row[]> = { product: [] };
    const { client } = fakeClient(collections);

    await new DocumentDriver(client).insert('product', { id: 'p1', owner: 'u1' });

    expect(collections.product).toEqual([{ id: 'p1', owner: 'u1' }]);
  });

  it('deletes the documents the filter targets, to prepare a scenario', async () => {
    const collections: Record<string, Row[]> = {
      product: [{ id: 'p1', owner: 'u1' }, { id: 'p2', owner: 'u2' }],
    };
    const { client, seen } = fakeClient(collections);

    await new DocumentDriver(client).deleteAll('product', { owner: 'u1' });

    expect(seen.deletedFilters[0]).toEqual({ owner: 'u1' });
    expect(collections.product).toEqual([{ id: 'p2', owner: 'u2' }]);
  });

  it('deletes the whole collection without a filter', async () => {
    const collections: Record<string, Row[]> = { product: [{ id: 'p1' }, { id: 'p2' }] };
    const { client } = fakeClient(collections);

    await new DocumentDriver(client).deleteAll('product');

    expect(collections.product).toEqual([]);
  });

  it('closes the client it was given', async () => {
    const { client, wasClosed } = fakeClient({});

    await new DocumentDriver(client).close();

    expect(wasClosed()).toBe(true);
  });

  describe('a collection as an observable slice', () => {
    // What existed before the act is not the act's: same guard as in SQL.
    it('returns only the documents that appeared since the mark', async () => {
      const product: Row[] = [{ id: 'p1', owner: 'u1' }];
      const { client } = fakeClient({ product });
      const slice = new DocumentDriver(client).table('product', { owner: 'u1' });

      const mark = await slice.mark();
      product.push({ id: 'p2', owner: 'u1' });

      const delta = await slice.since(mark);

      expect(delta.created).toEqual([{ id: 'p2', owner: 'u1' }]);
      expect(delta.removed).toEqual([]);
    });

    it('is named after its collection, for diagnostics', async () => {
      const { client } = fakeClient({ product: [] });

      expect(new DocumentDriver(client).table('product').name).toBe('mongo:product');
    });

    // Without a key, an updated document counts as a removal and an addition; with it, as an update.
    it('follows the declared key to tell what the same document is', async () => {
      const product: Row[] = [{ id: 'p1', statut: 'listed' }];
      const { client } = fakeClient({ product });
      const driver = new DocumentDriver(client);

      const byContent = driver.table('product');
      const byKey = driver.table('product', {}, 'id');

      const contentMark = await byContent.mark();
      const keyMark = await byKey.mark();
      product[0] = { id: 'p1', statut: 'unlisted' };

      expect((await byContent.since(contentMark)).created).toHaveLength(1);
      expect(await byKey.since(keyMark)).toEqual({
        created: [],
        updated: [{ before: { id: 'p1', statut: 'listed' }, after: { id: 'p1', statut: 'unlisted' } }],
        removed: [],
      });
    });
  });
});

describe('DocumentDriver on nested documents', () => {
  it('inserts a nested document as it is, without a cast', async () => {
    const { client } = fakeClient({});
    const driver = new DocumentDriver(client);

    await driver.insert('products', { sku: 'p1', product: { warehouse_id: 'W-1', states: [{ name: 'listed' }] } });

    expect(await driver.rows('products')).toEqual([{ sku: 'p1', product: { warehouse_id: 'W-1', states: [{ name: 'listed' }] } }]);
  });

  it('passes a path filter to the server as it is', async () => {
    const { client, seen } = fakeClient({ products: [] });

    await new DocumentDriver(client).rows('products', { 'product.warehouse_id': 'W-1' });

    expect(seen.findFilters[0]).toEqual({ 'product.warehouse_id': 'W-1' });
  });

  it('fingerprints a collection by count and a sum of document hashes, computed by the server', async () => {
    const { client, seen } = fakeClient({ products: [{ sku: 'p1' }, { sku: 'p2' }] });

    const slice = new DocumentDriver(client).table('products', { warehouseId: 'W-1' });
    const fingerprint = (slice as { fingerprint?: () => Promise<string> }).fingerprint;

    expect(await fingerprint!()).toBe('2:99');
    expect(seen.pipelines[0]).toEqual([
      { $match: { warehouseId: 'W-1' } },
      { $group: { _id: null, n: { $sum: 1 }, h: { $sum: { $toHashedIndexKey: '$$ROOT' } } } },
    ]);
  });
});

describe('DocumentDriver on an engine without fingerprint', () => {
  // The fingerprint is optional in the port: a store that cannot hash is read whole instead.
  it('exposes no fingerprint, so that the observation reads the documents', () => {
    const client: DocumentClient = {
      engine: 'memory',
      find: async () => [],
      insert: async () => undefined,
      deleteAll: async () => undefined,
      close: async () => undefined,
    };

    const slice = new DocumentDriver(client).table('products');

    expect(slice.fingerprint).toBeUndefined();
    expect(slice.name).toBe('memory:products');
  });
});
