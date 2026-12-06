import { describe, expect, it } from 'vitest';
import { absenceCheckOf, outputCheckOf } from '../../../../../src/model/judgements/project/outputs/output-check';

describe('how far the steps of a scenario checked one of its outputs', () => {
  it('says an output verified when every step checking it passed', () => {
    expect(outputCheckOf(['passed', 'passed'])).toBe('verified');
  });

  it('says an output broken as soon as one step checking it failed, even beside a step not run', () => {
    expect(outputCheckOf(['skipped', 'failed'])).toBe('broken');
  });

  it('says an output unplayed when a step checking it did not run, the scenario stopped before it', () => {
    expect(outputCheckOf(['passed', 'skipped'])).toBe('unplayed');
    expect(outputCheckOf(['undefined'])).toBe('unplayed');
    expect(outputCheckOf(['unknown'])).toBe('unplayed');
  });

  it('judges nothing of an output no step checks', () => {
    expect(outputCheckOf([])).toBeUndefined();
  });
});

describe('how far the steps of a scenario checked one of its absences', () => {
  it('reads the steps checking the absence first', () => {
    expect(absenceCheckOf(['skipped'], 'failed')).toBe('unplayed');
    expect(absenceCheckOf(['failed'], 'failed')).toBe('broken');
    expect(absenceCheckOf(['passed'], 'failed')).toBe('verified');
  });

  it('says an absence no step names verified only in a scenario that passed every step', () => {
    expect(absenceCheckOf([], 'passed')).toBe('verified');
    expect(absenceCheckOf([], 'failed')).toBe('unplayed');
  });

  it('says an absence unplayed without a run, nothing having checked it', () => {
    expect(absenceCheckOf([], undefined)).toBe('unplayed');
  });
});
