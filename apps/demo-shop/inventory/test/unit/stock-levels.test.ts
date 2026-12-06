import { describe, expect, it } from 'vitest';

import { skusAsked } from '../../src/stock-levels.ts';

describe('the products a stock reading asks for', () => {
  it('are the names of ?skus, without the empty ones', () => {
    expect(skusAsked({ skus: 'mug-blue,,mug-red,' })).toEqual(['mug-blue', 'mug-red']);
  });

  it('are none when the query does not name them', () => {
    expect(skusAsked(undefined)).toBeUndefined();
    expect(skusAsked({ other: 'x' })).toBeUndefined();
  });
});
