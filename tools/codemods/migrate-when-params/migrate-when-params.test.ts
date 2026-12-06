import { describe, expect, it } from 'vitest';
import { migrateWhenParams } from './migrate-when-params';

const migrated = (source: string) => migrateWhenParams(source).content;

describe('the params of a stub, moved to whenParams', () => {
  it.each([
    ['productReviews.succeeds({ sku }, { reviews: [] })', 'productReviews.whenParams({ sku }).succeeds({ reviews: [] })'],
    ['hideOrder.succeeds({ orderId }, undefined)', 'hideOrder.whenParams({ orderId }).succeeds()'],
    ['readOrder.succeeds(where, (prev) => ({ ...prev, total: 3 }))', 'readOrder.whenParams(where).succeeds((prev) => ({ ...prev, total: 3 }))'],
    ['whoAmI.merges({ token }, { roles: [] })', 'whoAmI.whenParams({ token }).merges({ roles: [] })'],
    ["photos.succeedsWithFile({ id }, 'beach.jpg')", "photos.whenParams({ id }).succeedsWithFile('beach.jpg')"],
    ["photos.succeedsWithFile(where, path, { type: 'image/png' })", "photos.whenParams(where).succeedsWithFile(path, { type: 'image/png' })"],
    ["readOrder.failsWith({ orderId }, 404, { error: 'none' })", "readOrder.whenParams({ orderId }).failsWith(404, { error: 'none' })"],
    ['readOrder.failsWith(where, 409)', 'readOrder.whenParams(where).failsWith(409)'],
    ['readOrder.failsWith(where, status, undefined)', 'readOrder.whenParams(where).failsWith(status)'],
    ['catalog.readProduct.unavailable({ sku })', 'catalog.readProduct.whenParams({ sku }).unavailable()'],
    ['catalog.readProduct.unknownResource(undefined)', 'catalog.readProduct.unknownResource()'],
    ['album.after(removePhotos, { id }).succeeds(rule)', 'album.after(removePhotos.whenParams({ id })).succeeds(rule)'],
    ['album.after(removePhotos, { id }).succeeds({ id }, { photos: [] })', 'album.after(removePhotos.whenParams({ id })).whenParams({ id }).succeeds({ photos: [] })'],
  ])('rewrites %s', (before, after) => {
    expect(migrated(`${before};`)).toBe(`${after};`);
  });

  it.each([
    'readOrder.succeeds({ id: "42" })',
    'readOrder.succeeds()',
    "photos.succeedsWithFile('beach.jpg', { type: 'image/jpeg' })",
    'readOrder.failsWith(503)',
    'readOrder.failsWith(503, { error: "down" })',
    'readOrder.failsWith(status)',
    'readOrder.unavailable()',
    'album.after(removePhotos).succeeds({ photos: [] })',
    'readOrder.whenParams({ orderId }).failsWith(status, body)',
    'refundPayment.whenBody.equals({ orderId }).succeeds({ ok: true })',
  ])('leaves alone a call that takes no params: %s', (source) => {
    expect(migrateWhenParams(`${source};`)).toEqual({ content: `${source};`, migrated: 0, manual: [] });
  });

  it('leaves to a person a call the syntax cannot tell, naming where it is', () => {
    const result = migrateWhenParams('readOrder.failsWith(code, body);', 'orders.steps.ts');

    expect(result).toEqual({ content: 'readOrder.failsWith(code, body);', migrated: 0, manual: ['orders.steps.ts:1  readOrder.failsWith(code, body)'] });
  });

  it('leaves to a person a touch given no partial, which would no longer compile', () => {
    expect(migrateWhenParams('whoAmI.merges({ token }, undefined);', 'auth.steps.ts').manual).toEqual(['auth.steps.ts:1  whoAmI.merges({ token }, undefined)']);
  });

  it('reads a component file, its markup included', () => {
    const before = 'export const Fixture = () => <Stub onReady={() => readOrder.succeeds({ orderId }, order)} />;';

    expect(migrateWhenParams(before, 'fixture.tsx').content).toBe('export const Fixture = () => <Stub onReady={() => readOrder.whenParams({ orderId }).succeeds(order)} />;');
  });

  it('names once a call left to a person inside one it rewrites', () => {
    const result = migrateWhenParams('api.after(write, undefined).merges(where, undefined);', 'steps.ts');

    expect(result.manual).toHaveLength(1);
  });

  it('keeps the layout of the arguments it does not move', () => {
    const before = `readOrder.succeeds({ orderId }, {\n  id: orderId,\n  total: 3,\n});`;

    expect(migrated(before)).toBe(`readOrder.whenParams({ orderId }).succeeds({\n  id: orderId,\n  total: 3,\n});`);
  });

  it('migrates every call of a file, once each', () => {
    const result = migrateWhenParams(`a.succeeds({ x }, b);\nc.unavailable({ y });\nc.unavailable({ y });`);

    expect(result.migrated).toBe(3);
    expect(migrateWhenParams(result.content).migrated).toBe(0);
  });
});
