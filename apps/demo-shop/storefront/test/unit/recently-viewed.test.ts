import { describe, expect, it } from 'vitest';
import { recentlyViewed, rememberViewed } from '../../common/src/recently-viewed';

function tab(initial: Record<string, string> = {}) {
  const kept = new Map(Object.entries(initial));
  return {
    kept,
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: string) => void kept.set(key, value),
  };
}

const lamp = { sku: 'desk-lamp', name: 'Desk lamp', image: '/lamp.webp' };
const chair = { sku: 'oak-chair', name: 'Oak chair' };

describe('the products a visitor viewed in this tab', () => {
  it('are none in a tab that viewed nothing, or kept something unreadable', () => {
    expect(recentlyViewed(tab())).toEqual([]);
    expect(recentlyViewed(tab({ 'recently-viewed': 'not json' }))).toEqual([]);
  });

  it('put the last viewed first, each product once', () => {
    const storage = tab();
    rememberViewed(storage, lamp);
    rememberViewed(storage, chair);
    rememberViewed(storage, lamp);

    expect(recentlyViewed(storage)).toEqual([lamp, chair]);
  });

  it('keep the four last ones only', () => {
    const storage = tab();
    for (const sku of ['a', 'b', 'c', 'd', 'e']) rememberViewed(storage, { sku, name: sku.toUpperCase() });

    expect(recentlyViewed(storage).map(({ sku }) => sku)).toEqual(['e', 'd', 'c', 'b']);
  });
});
