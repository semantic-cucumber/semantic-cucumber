import { describe, expect, it } from 'vitest';
import { defaultWayStatusOf, runStatusOf, type RunReading } from '../../../../../src/report/pages/run-report/front/front-runs';

const CART = { key: 'cart/add.feature:4|A customer adds a product to the cart', feature: 'features/cart/add.feature', scenario: 'A customer adds a product to the cart' };
const KEY = 'cart/add.feature:4|A customer adds a product to the cart';
const VIA = `${KEY} · via the product page`;
const played: RunReading = {
  byScenario: { [KEY]: { status: 'passed' }, [VIA]: { status: 'failed' } },
  variants: { [KEY]: [{ way: 'the product page', key: VIA, status: 'failed' }] },
};

describe('the status of a front scenario', () => {
  it('fails a scenario passed by default whose other way failed, where the tree, the pages and the sheets list it', () => {
    expect(runStatusOf(CART, played)).toBe('failed');
  });

  it('keeps apart the status of its default way, which the bar of its ways shows', () => {
    expect(defaultWayStatusOf(CART, played)).toBe('passed');
  });
});
