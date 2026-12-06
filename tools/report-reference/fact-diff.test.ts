import { describe, expect, it } from 'vitest';
import { describeDiff, diffFacts, isEmptyDiff } from './fact-diff';

describe('diffFacts', () => {
  it('finds nothing between two equal lists', () => {
    expect(isEmptyDiff(diffFacts(['corpus scenarios · 12'], ['corpus scenarios · 12']))).toBe(true);
  });

  it('tells the facts that appeared from those that disappeared', () => {
    expect(diffFacts(['right A · customer: allowed', 'case A · forbidden: uncovered'], ['right A · customer: allowed', 'case A · forbidden: covered'])).toEqual({
      appeared: ['case A · forbidden: covered'],
      disappeared: ['case A · forbidden: uncovered'],
    });
  });
});

describe('describeDiff', () => {
  it('ranges the changes by section then subject, a changed fact as a pair', () => {
    const diff = diffFacts(
      ['case Add a warehouse · forbidden: uncovered', 'right Add a warehouse · customer: allowed'],
      ['case Add a warehouse · forbidden: covered', 'right Add a warehouse · customer: allowed', 'right Add a warehouse · merchandiser: allowed'],
    );

    expect(describeDiff(diff)).toEqual([
      'case',
      '  Add a warehouse',
      '    - forbidden: uncovered',
      '    + forbidden: covered',
      'right',
      '  Add a warehouse',
      '    + merchandiser: allowed',
    ]);
  });
});
