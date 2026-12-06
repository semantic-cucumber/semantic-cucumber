import { describe, expect, it } from 'vitest';
import { runStandingOf } from '../../../../../src/model/judgements/project/run/run-standing';

describe('how a scenario stands in a run', () => {
  it('is left out when the run holds nothing of it: the run had not to play it', () => {
    expect(runStandingOf(undefined)).toBe('leftOut');
  });

  it('is skipped when the run was to play it and skipped it: nothing of it was observed, and no other run will play it', () => {
    expect(runStandingOf('skipped')).toBe('skipped');
  });

  it('is played once it passed or failed, and when a step stopped it on the way', () => {
    expect((['passed', 'failed', 'pending', 'undefined', 'ambiguous'] as const).map(runStandingOf)).toEqual(['played', 'played', 'played', 'played', 'played']);
  });
});
