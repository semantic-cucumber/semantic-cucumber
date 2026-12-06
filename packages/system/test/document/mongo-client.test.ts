import { describe, expect, it, vi } from 'vitest';
import { mongodbClient } from '../../src/document/mongo-client';

describe('mongodbClient — borrowed (Db) vs config → lazy (url)', () => {
  it('borrows an already open Db: reads through its collection, close() is a no-op', async () => {
    const find = vi.fn(() => ({ toArray: async () => [{ sku: 'p1' }] }));
    const db = { collection: vi.fn(() => ({ find }) as never) };

    const client = mongodbClient(db);

    expect(await client.find('products', { 'product.warehouse_id': 'W-1' })).toEqual([{ sku: 'p1' }]);
    expect(db.collection).toHaveBeenCalledWith('products');
    expect(find).toHaveBeenCalledWith({ 'product.warehouse_id': 'W-1' });
    await expect(client.close()).resolves.toBeUndefined();
  });

  it('names itself mongo, for diagnostics', () => {
    expect(mongodbClient({ url: 'mongodb://localhost:27017/test' }).engine).toBe('mongo');
  });

  it('config { url }: lazy construction — does not connect', async () => {
    // Closing a never used client does not even load the driver.
    await expect(mongodbClient({ url: 'mongodb://localhost:27017/test' }).close()).resolves.toBeUndefined();
  });

  it('config { url }: the connection opens on the first operation', async () => {
    const client = mongodbClient({ url: 'mongodb://127.0.0.1:1/never?serverSelectionTimeoutMS=200' });

    // The first call loads the `mongodb` driver (missing here → install message) or opens the connection (fails
    // on this URL): either way it rejects, which proves nothing was open before.
    await expect(client.insert('products', { a: 1 })).rejects.toThrow();
  });
});
