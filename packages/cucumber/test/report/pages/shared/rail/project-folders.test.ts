import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { distinguishingFolders } from '../../../../../src/report/pages/shared/rail/project-folders';

// The registry holds the paths of the machine: `C:\work\...` on Windows.
const at = (posix: string): string => path.resolve(posix);

describe('the folder that tells apart projects of one name', () => {
  it('is the parent folder when it differs', () => {
    const folders = distinguishingFolders([
      { name: 'orders', path: at('/work/story-story-book/apps/demo-shop/orders') },
      { name: 'orders', path: at('/work/codex-try/orders') },
    ]);
    expect(folders.get(at('/work/story-story-book/apps/demo-shop/orders'))).toBe('demo-shop');
    expect(folders.get(at('/work/codex-try/orders'))).toBe('codex-try');
  });

  it('climbs until the folders differ, for two clones of one repository', () => {
    const folders = distinguishingFolders([
      { name: 'orders', path: at('/work/one/apps/demo-shop/orders') },
      { name: 'orders', path: at('/work/two/apps/demo-shop/orders') },
    ]);
    expect(folders.get(at('/work/one/apps/demo-shop/orders'))).toBe('one/apps/demo-shop');
    expect(folders.get(at('/work/two/apps/demo-shop/orders'))).toBe('two/apps/demo-shop');
  });

  it('is the project folder itself when the copies sit side by side under one name', () => {
    const folders = distinguishingFolders([
      { name: 'integration', path: at('/tmp/model-compare/storefront') },
      { name: 'integration', path: at('/tmp/model-compare/orders') },
    ]);
    expect([...folders.values()]).toEqual(['storefront', 'orders']);
  });

  it('is the id of a project the store alone knows, which lies in no folder', () => {
    const folders = distinguishingFolders([
      { name: 'Orders', path: 'store:k3v9x2mq4tza' },
      { name: 'Orders', path: at('/work/orders') },
    ]);
    expect([...folders]).toEqual([['store:k3v9x2mq4tza', 'k3v9x2mq4tza'], [at('/work/orders'), 'orders']]);
  });

  it('gives none to a project whose name is its own', () => {
    const folders = distinguishingFolders([
      { name: 'orders', path: at('/work/demo-shop/orders') },
      { name: 'shipping', path: at('/work/demo-shop/shipping') },
    ]);
    expect(folders.size).toBe(0);
  });
});
