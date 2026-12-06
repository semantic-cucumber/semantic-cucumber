import { describe, expect, it } from 'vitest';
import { closestAmong } from '../../src/support/closest-word';

describe('the word a mistyped one most likely meant', () => {
  it('finds a word one letter away, or with two letters swapped', () => {
    expect([closestAmong('order', ['orders', 'catalog']), closestAmong('catlaog', ['orders', 'catalog'])]).toEqual(['orders', 'catalog']);
  });

  it('proposes nothing when no candidate is close enough', () => {
    expect(closestAmong('shipping', ['orders', 'catalog'])).toBeUndefined();
  });
});
