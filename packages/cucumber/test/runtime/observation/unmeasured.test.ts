import { describe, expect, it } from 'vitest';
import { unmeasuredSystemsOf } from '../../../src/runtime/observation/unmeasured';

describe('the declared systems no phrase measures', () => {
  it('names a declared system no phrase names, under none of its names', () => {
    expect(unmeasuredSystemsOf(new Map([['shopCache', ['redis:shopCache']]]), new Set())).toEqual(['shopCache']);
  });

  it('leaves out a system a phrase measures', () => {
    expect(unmeasuredSystemsOf(new Map([['mailbox', ['mail:outbox']]]), new Set(['mail:outbox']))).toEqual([]);
  });

  it('counts a view as measured when a phrase measures an observable nested in its tables', () => {
    expect(unmeasuredSystemsOf(new Map([['shopDb', ['db:shop', 'db:shop.orders']]]), new Set(['db:shop.orders.created']))).toEqual([]);
  });

  it('does not take a system for measured because another one shares the start of its name', () => {
    expect(unmeasuredSystemsOf(new Map([['shopDb', ['db:shop']]]), new Set(['db:shopping.carts.created']))).toEqual(['shopDb']);
  });

  it('names them in order', () => {
    expect(unmeasuredSystemsOf(new Map([['zeta', ['z']], ['alpha', ['a']]]), new Set())).toEqual(['alpha', 'zeta']);
  });
});
