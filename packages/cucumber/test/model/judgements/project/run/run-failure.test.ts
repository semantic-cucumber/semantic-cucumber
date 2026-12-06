import { describe, expect, it } from 'vitest';
import { failingByStatusOf, playedStrictly, scenariosFailingTheRun, statusFailsTheRun } from '../../../../../src/model/judgements/project/run/run-failure';

describe('the statuses that fail a run, as Cucumber says them', () => {
  it('fail it for a failed, an undefined and an ambiguous scenario', () => {
    expect(['failed', 'undefined', 'ambiguous'].map((status) => statusFailsTheRun(status as 'failed', true))).toEqual([true, true, true]);
  });

  it('never fail it for a skipped or an unknown scenario', () => {
    expect([statusFailsTheRun('skipped', true), statusFailsTheRun('unknown', true)]).toEqual([false, false]);
  });

  it('fail it for a scenario to do only when Cucumber played strictly', () => {
    expect([statusFailsTheRun('pending', true), statusFailsTheRun('pending', false)]).toEqual([true, false]);
  });
});

describe('the scenarios that fail a run', () => {
  it('count the failed and those whose status fails the run, never the skipped', () => {
    const tally = { passed: 5, failed: 1, other: 2, byStatus: { undefined: 1, ambiguous: 1, skipped: 2 }, total: 10 };

    expect(scenariosFailingTheRun(tally, true)).toBe(3);
  });

  it('leave out the scenarios to do of a run played without strict mode', () => {
    const tally = { passed: 3, failed: 0, other: 0, byStatus: { pending: 2 }, total: 5 };

    expect([scenariosFailingTheRun(tally, true), scenariosFailingTheRun(tally, false)]).toEqual([2, 0]);
  });

  it('count the unresolved scenarios of a model frozen before each status was named', () => {
    expect(scenariosFailingTheRun({ passed: 9, failed: 2, other: 1, total: 12 }, true)).toBe(3);
  });
});

describe('whether a run was played strictly', () => {
  it('was, unless one of its scenarios says Cucumber played without strict mode', () => {
    expect([playedStrictly([{}, {}]), playedStrictly([{}, { notStrict: true }])]).toEqual([true, false]);
  });
});

const tally = (failed: number, byStatus: Readonly<Record<string, number>>) => ({ passed: 204, failed, other: 0, total: 212, byStatus }) as never;

describe('the scenarios failing a run, by what each is', () => {
  it('are those that failed first, then those not defined, ambiguous, and left to do under a strict run', () => {
    expect(failingByStatusOf(tally(3, { undefined: 5, pending: 1, skipped: 2 }), true)).toEqual([
      { status: 'failed', count: 3 },
      { status: 'undefined', count: 5 },
      { status: 'pending', count: 1 },
    ]);
  });

  it('leave out a scenario left to do when the run is not strict, and one skipped always', () => {
    expect(failingByStatusOf(tally(0, { pending: 1, skipped: 2 }), false)).toEqual([]);
  });

  it('count as many as the run says fail it', () => {
    expect(scenariosFailingTheRun(tally(3, { undefined: 5, pending: 1, skipped: 2 }), true)).toBe(9);
  });
});
