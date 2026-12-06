import { describe, expect, it } from 'vitest';
import { pairOneToOne } from '../../../src/runtime/fact-checks/one-to-one-pairing';

const pairing = (matches: boolean[][], observedCount: number) =>
  pairOneToOne(matches.length, observedCount, (expected, observed) => matches[expected]?.[observed] === true);

describe('pairOneToOne', () => {
  it('pairs each expected item with its observed one, leaving nothing over', () => {
    expect(pairing([[true, false], [false, true]], 2)).toEqual({ unpairedExpected: [], unpairedObserved: [] });
  });

  it('undoes a greedy pairing to find a complete one', () => {
    // The first expected item matches both, the second only the first observed one.
    expect(pairing([[true, true], [true, false]], 2)).toEqual({ unpairedExpected: [], unpairedObserved: [] });
  });

  it('returns the expected items without an observed one and the observed ones without an expected one', () => {
    expect(pairing([[true, false, false], [true, false, false]], 3)).toEqual({ unpairedExpected: [1], unpairedObserved: [1, 2] });
  });
});
