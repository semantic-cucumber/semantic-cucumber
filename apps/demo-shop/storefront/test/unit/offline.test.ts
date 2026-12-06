import { describe, expect, it } from 'vitest';
import { canCheckOut } from '../../common/src/offline';

describe('checking out a cart', () => {
  it('is offered for a cart with something in it, with the network', () => {
    expect(canCheckOut(2, true)).toBe(true);
  });

  it('waits for the network: the order would go nowhere', () => {
    expect(canCheckOut(2, false)).toBe(false);
  });

  it('is never offered for an empty cart', () => {
    expect(canCheckOut(0, true)).toBe(false);
  });
});
