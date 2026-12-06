import { describe, expect, it } from 'vitest';
import { reachedItsChecks, unjudgedEffectsOf, unverifiedEffectsOf } from '../../../../../src/model/judgements/project/migration/unverified-effects';

const moved = [{ system: 'db:audit.events' }];

describe('the effects a scenario left unverified', () => {
  it('are those no phrase checked, in a scenario that passed', () => {
    expect(unverifiedEffectsOf({ status: 'passed', silentEffects: moved })).toEqual(moved);
  });

  it('are none in a scenario that failed: it stopped before the phrase that would have checked them', () => {
    expect(unverifiedEffectsOf({ status: 'failed', silentEffects: moved })).toEqual([]);
    expect(unverifiedEffectsOf({ status: 'undefined', silentEffects: moved })).toEqual([]);
  });

  it('are none without a run', () => {
    expect(unverifiedEffectsOf(undefined)).toEqual([]);
  });
});

describe('the effects a scenario left that nothing can judge', () => {
  it('are those no phrase had checked when a scenario stopped before its end', () => {
    expect(unjudgedEffectsOf({ status: 'failed', silentEffects: moved })).toEqual(moved);
    expect(unjudgedEffectsOf({ status: 'undefined', silentEffects: moved })).toEqual(moved);
  });

  it('are none in a scenario that passed: each of them is judged unverified', () => {
    expect(unjudgedEffectsOf({ status: 'passed', silentEffects: moved })).toEqual([]);
  });

  it('are none without a run', () => {
    expect(unjudgedEffectsOf(undefined)).toEqual([]);
  });
});

describe('a scenario that reached its checks', () => {
  it('is one that passed, and no other', () => {
    expect(['passed', 'failed', 'undefined', 'pending', 'skipped', undefined].map((status) => reachedItsChecks({ status }))).toEqual([true, false, false, false, false, false]);
    expect(reachedItsChecks(undefined)).toBe(false);
  });
});
