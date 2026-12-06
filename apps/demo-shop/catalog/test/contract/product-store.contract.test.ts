import { MongoClient, type Db } from 'mongodb';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { MongoProductStore } from '../../src/mongo-product-store.ts';
import type { Product } from '../../src/product.ts';

const MONGO_URL = process.env['CONTRACT_MONGO_URL'];
const blueMug: Product = { sku: 'mug-blue', name: 'Blue mug', category: 'mugs', price: 1290, status: 'ON_SALE' };

// Opt-in: needs the bench MongoDB up (`npm run test:contract` in the bench). The database is the contract's own.
describe.skipIf(MONGO_URL === undefined)('the product store on MongoDB', () => {
  let client: MongoClient;
  let database: Db;
  let store: MongoProductStore;

  beforeAll(async () => {
    client = await new MongoClient(MONGO_URL!).connect();
    database = client.db();
    store = new MongoProductStore(database);
  });

  beforeEach(async () => {
    await database.collection('products').deleteMany({});
    await database.collection('price_history').deleteMany({});
  });

  afterAll(async () => {
    await client.close();
  });

  it('finds a recorded product by its SKU, without the database id', async () => {
    await store.insert(blueMug);
    expect(await store.find('mug-blue')).toEqual(blueMug);
  });

  it('finds nothing for an unknown SKU', async () => {
    expect(await store.find('mug-none')).toBeUndefined();
  });

  it('changes the status and the price of a product', async () => {
    await store.insert(blueMug);

    await store.setStatus('mug-blue', 'WITHDRAWN');
    await store.setPrice('mug-blue', 1490);

    expect(await store.find('mug-blue')).toEqual({ ...blueMug, status: 'WITHDRAWN', price: 1490 });
  });

  it('lists the products on sale of a category, by SKU', async () => {
    await store.insert({ ...blueMug, sku: 'mug-red' });
    await store.insert(blueMug);
    await store.insert({ ...blueMug, sku: 'mug-draft', status: 'DRAFT' });
    await store.insert({ ...blueMug, sku: 'plate-blue', category: 'plates' });

    expect((await store.onSaleIn('mugs')).map((product) => product.sku)).toEqual(['mug-blue', 'mug-red']);
  });

  it('keeps every price change in the history', async () => {
    await store.record({ sku: 'mug-blue', price: 1490, previousPrice: 1290, changedAt: 42 });

    expect(await database.collection('price_history').find({}, { projection: { _id: 0 } }).toArray()).toEqual([
      { sku: 'mug-blue', price: 1490, previousPrice: 1290, changedAt: 42 },
    ]);
  });
});
