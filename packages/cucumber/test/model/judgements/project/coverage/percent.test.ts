import { describe, expect, it } from 'vitest';
import { percentOf, shownPercent } from '../../../../../src/model/judgements/project/coverage/percent';

describe('a percentage the report shows', () => {
  it('keeps one decimal, rounded to the nearest', () => {
    expect(shownPercent(65.67)).toBe(65.7);
    expect(shownPercent(65.64)).toBe(65.6);
    expect(percentOf(2, 3)).toBe(66.7);
  });

  it('shows a whole number without a decimal', () => {
    expect(percentOf(33, 50)).toBe(66);
  });

  it('never rounds up onto a threshold it has not reached: it cuts instead', () => {
    expect(shownPercent(79.97)).toBe(79.9);
    expect(shownPercent(49.96)).toBe(49.9);
    expect(percentOf(1999, 2000)).toBe(99.9);
  });

  it('says a threshold reached exactly as it is', () => {
    expect(percentOf(4, 5)).toBe(80);
    expect(percentOf(200, 200)).toBe(100);
  });

  it('keeps 0 for nothing covered: a part, however small, shows above it', () => {
    expect(percentOf(0, 200)).toBe(0);
    expect(percentOf(1, 5000)).toBe(0.1);
  });
});
