import { beforeEach, describe, expect, it } from 'vitest';
import { loggedRunsOf } from '../../../src/entry-points/formatters/collected-runs';
import { effectsJudgementLog } from '../../../src/runtime/observation/closing/effects-judgement-log';
import { executionLog } from '../../../src/runtime/observation/execution-log';

const placed = { feature: 'features/orders/place.feature', line: 3, scenario: 'An order is placed' };
const shipped = { feature: 'features/shipping/ship.feature', line: 9, scenario: 'A confirmed order is shipped' };

beforeEach(() => {
  executionLog.reset();
  effectsJudgementLog.reset();
});

describe('why the effects of a scenario are not judged, as the runs carry it', () => {
  it('gives a scenario the rule that set it apart, and none to a scenario judged', () => {
    effectsJudgementLog.record(placed, undefined);
    executionLog.recordOutcome(placed, 'passed');
    effectsJudgementLog.record(shipped, 'eventReceived');
    executionLog.recordOutcome(shipped, 'passed');

    expect(loggedRunsOf(executionLog).map((run) => [run.scenario, run.effectsNotJudged])).toEqual([
      ['An order is placed', undefined],
      ['A confirmed order is shipped', 'eventReceived'],
    ]);
  });

  // Under --retry a scenario that failed in a Given closes with no act, then passes: its last closing is the one that counts.
  it('forgets the rule of an attempt once a later attempt of the scenario was judged', () => {
    effectsJudgementLog.record(placed, 'noAct');
    executionLog.recordOutcome(placed, 'failed');
    effectsJudgementLog.record(placed, undefined);
    executionLog.recordOutcome(placed, 'passed');

    expect(loggedRunsOf(executionLog).at(-1)).toMatchObject({ scenario: 'An order is placed', status: 'passed' });
    expect(loggedRunsOf(executionLog).at(-1)?.effectsNotJudged).toBeUndefined();
  });
});
