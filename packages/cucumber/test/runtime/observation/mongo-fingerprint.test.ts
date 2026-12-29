import { afterEach, describe, expect, it } from 'vitest';
import { collection, Systems } from '@semantic-cucumber/system';
import { useDrivers } from '@semantic-cucumber/system/internal';
import { Drivers, forgetDrivers } from '@semantic-cucumber/system/internal';
import type { AnyObservable } from '../../../src/runtime/observation/observation';
import { fingerprintOf } from '../../../src/runtime/observation/sentinel-fingerprints';

interface Product extends Record<string, unknown> {
  readonly sku: string;
  readonly price: number;
}

const rug: Product = { sku: 'floor-rug', price: 59 };
const lampAt = (price: number): Product => ({ sku: 'desk-lamp', price });

/** The products a view declares. The server hashes as an index does: 19.1 and 19.9 share theirs. */
async function watchedFingerprintOf(products: readonly Product[]): Promise<string> {
  const served = {
    find: () => ({ toArray: async () => [...products] }),
    aggregate: () => ({ toArray: async () => [{ n: products.length, h: products.reduce((sum, { price }) => sum + Math.trunc(price), 0) }] }),
    insertMany: async () => undefined,
    deleteMany: async () => undefined,
  };
  useDrivers({ document: { default: Drivers.mongo({ collection: () => served }) } });
  const catalog = Systems.DocumentDatabase.create({ name: 'mongo:catalog', collections: { products: collection<Product>('products', { key: 'sku' }) } });
  return fingerprintOf(catalog.collections.products as unknown as AnyObservable)!();
}

afterEach(() => forgetDrivers());

describe('the fingerprint of a watched MongoDB collection', () => {
  it('moves when a price changes by its decimals alone', async () => {
    expect(await watchedFingerprintOf([lampAt(19.9), rug])).not.toBe(await watchedFingerprintOf([lampAt(19.1), rug]));
  });

  it('comes back to the same value with the same content, whatever the order the server gives it in', async () => {
    expect(await watchedFingerprintOf([rug, lampAt(19.1)])).toBe(await watchedFingerprintOf([lampAt(19.1), rug]));
  });
});
