import { describe, expect, it } from 'vitest';
import { StepMatcher } from '../../../src/analysis/phrases/matcher';

describe('the matcher shared by the passes of an analysis and by the analyses that follow', () => {
  it('is the same for the same parameter types, actor types and policy, whatever arrays carry them', () => {
    const first = StepMatcher.shared([{ name: 'colour', regexp: 'red|blue' }], ['customer']);
    const again = StepMatcher.shared([{ name: 'colour', regexp: 'red|blue' }], ['customer']);

    expect(again).toBe(first);
  });

  it('differs as soon as a parameter type, an actor type or the policy differs', () => {
    const base = StepMatcher.shared([{ name: 'colour', regexp: 'red|blue' }], ['customer']);

    expect(StepMatcher.shared([{ name: 'colour', regexp: 'red|green' }], ['customer'])).not.toBe(base);
    expect(StepMatcher.shared([{ name: 'colour', regexp: 'red|blue' }], ['customer', 'agent'])).not.toBe(base);
    expect(StepMatcher.shared([{ name: 'colour', regexp: 'red|blue' }], ['customer'], 'lenient')).not.toBe(base);
  });

  it('answers a text and a phrase asked again as the first time', () => {
    const matcher = StepMatcher.shared([{ name: 'colour', regexp: 'red|blue' }], []);

    expect(matcher.match('the car is red', 'the car is {colour}')).toEqual({ values: ['red'] });
    expect(matcher.match('the car is red', 'the car is {colour}')).toEqual({ values: ['red'] });
    expect(matcher.match('the car is pink', 'the car is {colour}')).toBeUndefined();
    expect(matcher.match('the car is pink', 'the car is {colour}')).toBeUndefined();
  });

  it('reads two regular expressions of the same source alike', () => {
    const matcher = StepMatcher.shared([], []);

    expect(matcher.match('a 12', /^a (\d+)$/)).toEqual({ values: ['12'] });
    expect(matcher.match('a 12', /^a (\d+)$/)).toEqual({ values: ['12'] });
  });
});
