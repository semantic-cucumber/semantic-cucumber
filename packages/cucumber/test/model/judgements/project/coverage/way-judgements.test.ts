import { describe, expect, it } from 'vitest';
import type { WayCoverage, WayRuns } from '../../../../../src/model/judgements/project/coverage/way-coverage';
import { stepLeftOutOfRun, unprovenCauseOf, unprovenWaysOf, wayStateOf } from '../../../../../src/model/judgements/project/coverage/way-judgements';

type Status = WayRuns['runs'][number]['status'];
const runsOf = (statuses: readonly (string | undefined)[]): WayRuns['runs'] => statuses.map((status, index) => ({ scenario: `Open the cart ${index}`, scenarioKey: `open-${index}`, key: `open-${index}`, ...(status === undefined ? {} : { status: status as Status }) }));
const way = (statuses: readonly string[]): WayRuns => ({ way: 'by the menu', isDefault: false, runs: runsOf(statuses) });
const step = (byDefault: readonly (string | undefined)[], another: readonly string[] = []): WayCoverage => ({
  step: 'the customer opens the cart',
  ways: [{ way: 'by its address', isDefault: true, runs: runsOf(byDefault) }, way(another)],
});

describe('why a way of doing no execution played', () => {
  it('is the command, for a run semantic-cucumber run did not play: Cucumber started otherwise plays the default way alone', () => {
    expect(unprovenCauseOf(way([]), true)).toBe('outsideRun');
  });

  it('is its variant, which played the way then stopped before its checks, on an undefined step', () => {
    expect(unprovenCauseOf(way(['undefined']), false)).toBe('variantStopped');
  });

  it('is its variant, which the run skipped whatever became of its scenario: it was never started', () => {
    expect(unprovenCauseOf(way(['skipped', 'skipped']), false)).toBe('variantSkipped');
    expect(unprovenCauseOf(way(['skipped', 'undefined']), false)).toBe('variantStopped');
  });

  it('is the run, which replayed no scenario through the way though it played one that goes through its step', () => {
    expect(unprovenCauseOf(way([]), false)).toBe('notReplayed');
  });
});

describe('a step the run left out', () => {
  it('is one none of whose scenarios the run played', () => {
    expect(stepLeftOutOfRun(step([undefined, undefined]))).toBe(true);
  });

  it('is not one a scenario of the run goes through, however that scenario ended', () => {
    expect([stepLeftOutOfRun(step([undefined, 'passed'])), stepLeftOutOfRun(step(['failed'])), stepLeftOutOfRun(step(['skipped']))]).toEqual([false, false, false]);
  });
});

describe('the ways of doing never played, after a run that left some steps out', () => {
  it('lists no way of a step the run left out: the run had not to play it', () => {
    expect(unprovenWaysOf([step([undefined, undefined])], true)).toEqual([]);
  });

  it('still lists a way the run did not replay though it played a scenario of its step', () => {
    expect(unprovenWaysOf([step([undefined, 'passed'])], true).map((each) => each.way)).toEqual(['by the menu']);
  });
});

describe('a way whose only run a refusal cut short', () => {
  const cut: WayRuns = { way: 'by the menu', isDefault: false, runs: [{ scenario: 'Refused', scenarioKey: 'refused', key: 'refused', status: 'passed', cutShort: true }] };

  it('is not proven, though its scenario passed', () => {
    expect(wayStateOf(cut)).toBe('unproven');
    expect(unprovenCauseOf(cut, false)).toBe('cutByRefusal');
  });

  it('is proven by another run that played its When to the end', () => {
    expect(wayStateOf({ ...cut, runs: [...cut.runs, ...runsOf(['passed'])] })).toBe('proven');
  });

  it('stays broken when a run failed with it', () => {
    expect(wayStateOf({ ...cut, runs: [{ ...cut.runs[0]!, status: 'failed' }] })).toBe('broken');
  });
});
