import { describe, expect, it } from 'vitest';
import { describeProvenance, readingOf, rootProvenance, stepInto, weakened } from '../../../src/runtime/observed-values/provenance';

const orders = rootProvenance(readingOf('the orders created'));

describe('where an observed value comes from', () => {
  it('is told by its reading, then by the path walked inside it', () => {
    expect(describeProvenance(orders)).toBe('the orders created');
    expect(describeProvenance(stepInto(stepInto(stepInto(orders, '[1]'), '.lines'), '[0]'))).toBe('the orders created, [1].lines[0]');
  });

  it('starts as a selection, and a step keeps the nature it had', () => {
    expect(orders.nature).toBe('selection');
    expect(stepInto(weakened(orders, 'derived'), '[0]').nature).toBe('derived');
  });

  it('never proves more after a step than before it', () => {
    expect(weakened(orders, 'derived').nature).toBe('derived');
    expect(weakened(weakened(orders, 'derived'), 'selection').nature).toBe('derived');
    expect(weakened(weakened(orders, 'mixed'), 'derived').nature).toBe('mixed');
    expect(weakened(weakened(orders, 'derived'), 'mixed').nature).toBe('mixed');
  });
});
