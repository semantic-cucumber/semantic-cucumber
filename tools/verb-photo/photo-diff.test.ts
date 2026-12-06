import { describe, expect, it } from 'vitest';
import { keyedRuns, photoDifferences, stableForm } from './photo-diff';

describe('stableForm', () => {
  it('drops the keys that change from one run to the next, at any depth', () => {
    expect(stableForm({ scenario: 'a', durationMs: 12, steps: [{ text: 'b', startedAt: '2026-11-11' }] }, ['durationMs', 'startedAt'])).toEqual({
      scenario: 'a',
      steps: [{ text: 'b' }],
    });
  });

  it('orders the items of a list by their content, an order no run keeps alike', () => {
    expect(stableForm({ rows: [{ b: 2 }, { a: 1 }] }, [], { unordered: true })).toEqual({ rows: [{ a: 1 }, { b: 2 }] });
  });

  it('orders the keys of an object so that two equal photos print alike', () => {
    expect(JSON.stringify(stableForm({ b: 1, a: { d: 2, c: 3 } }, []))).toBe('{"a":{"c":3,"d":2},"b":1}');
  });
});

describe('photoDifferences', () => {
  it('finds none between two photos equal but for their volatile keys', () => {
    expect(photoDifferences({ verb: 'shown', at: 1 }, { verb: 'shown', at: 2 }, { volatile: ['at'] })).toEqual([]);
  });

  it('names the path of each value that differs, what it was and what it is', () => {
    expect(photoDifferences({ steps: [{ verb: 'shown' }, { verb: 'holdsIn' }] }, { steps: [{ verb: 'shown' }, { verb: 'shown' }] }, { volatile: [] })).toEqual([
      'steps[1].verb: "holdsIn" → "shown"',
    ]);
  });

  it('tells a key that appeared from one that disappeared', () => {
    expect(photoDifferences({ a: 1 }, { b: 1 }, { volatile: [] })).toEqual(['a: 1 → (absent)', 'b: (absent) → 1']);
  });

  it('tells an array that grew or shrank by the items it gained or lost', () => {
    expect(photoDifferences({ rows: [1] }, { rows: [1, 2] }, { volatile: [] })).toEqual(['rows[1]: (absent) → 2']);
  });

  it('compares the photo after with the photo before as the expected change rewrites it', () => {
    const expected = (before: unknown): unknown => JSON.parse(JSON.stringify(before).replaceAll('"holdsIn"', '"shown"'));

    expect(photoDifferences({ verb: 'holdsIn' }, { verb: 'shown' }, { volatile: [], expected })).toEqual([]);
  });

  it('finds none between two photos listing the same items in another order, when told order does not matter', () => {
    expect(photoDifferences({ rows: ['b', 'a'] }, { rows: ['a', 'b'] }, { volatile: [], unordered: true })).toEqual([]);
  });

  it('stops at the limit it is given, saying how many more differ', () => {
    expect(photoDifferences({ a: 1, b: 1, c: 1 }, { a: 2, b: 2, c: 2 }, { volatile: [], limit: 2 })).toEqual(['a: 1 → 2', 'b: 1 → 2', '… and 1 more']);
  });
});

describe('keyedRuns', () => {
  it('keys each run by its scenario, a run played twice numbered after the first', () => {
    expect(keyedRuns([{ feature: 'a.feature', line: 3, status: 'passed' }, { feature: 'a.feature', line: 3, status: 'failed' }, { feature: 'b.feature', line: 1 }])).toEqual({
      'a.feature:3': { feature: 'a.feature', line: 3, status: 'passed' },
      'a.feature:3 #2': { feature: 'a.feature', line: 3, status: 'failed' },
      'b.feature:1': { feature: 'b.feature', line: 1 },
    });
  });
});

describe('photoDifferences with known noise', () => {
  it('leaves out the differences under a path two runs of the same state already differ on', () => {
    expect(photoDifferences({ runs: { 'a:1': { silent: [1] }, 'b:2': { status: 'passed' } } }, { runs: { 'a:1': { silent: [] }, 'b:2': { status: 'failed' } } }, { volatile: [], noise: ['runs.a:1.silent'] })).toEqual([
      'runs.b:2.status: "passed" → "failed"',
    ]);
  });
});
