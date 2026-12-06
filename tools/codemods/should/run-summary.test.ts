import { describe, expect, it } from 'vitest';
import { summaryOf } from './run-summary';

const ORDERS = { file: 'orders/steps/orders.steps.ts', changed: true, rewrites: [{ line: 3, verb: 'contain' }, { line: 9, verb: 'beEmpty' }], reports: [] };
const CART = { file: 'storefront/steps/cart.steps.ts', changed: true, rewrites: [{ line: 12, verb: 'contain' }], reports: [{ line: 40, reason: 'created ?? [] is a fallback' }] };
const PRODUCTS = { file: 'catalog/steps/products.steps.ts', changed: false, rewrites: [], reports: [] };

describe('the summary of a run of the rules', () => {
  it('names the files rewritten, counts the checks written by verb and lists what was left with its place', () => {
    expect(summaryOf([ORDERS, CART, PRODUCTS], true)).toBe(`rewrote  orders/steps/orders.steps.ts
rewrote  storefront/steps/cart.steps.ts

2 file(s) rewritten.
Checks written: contain 2, beEmpty 1.

1 assertion(s) left as they are:
storefront/steps/cart.steps.ts:40  created ?? [] is a fallback`);
  });

  it('speaks of what it would do when nothing is written, and says none when there is nothing', () => {
    expect(summaryOf([PRODUCTS], false)).toBe(`
0 file(s) to rewrite.
Checks written: none.

0 assertion(s) left as they are:`);
  });
});
