import { describe, expect, it } from 'vitest';
import { executionsReadOf, failingExecutionsOf, failingScenariosOf, scenarioStatusOf, tellingExecutionOf } from '../../../../../src/model/judgements/project/run/scenario-status';

const ORDER = 'ordering/place-order.feature:14|An order is confirmed';
const LEGACY = `${ORDER} · via the legacy route`;
const CART = `${ORDER} · via the cart`;
const REFUND = 'ordering/refund.feature:3|A refund';
const STRICT = true;
const NOT_STRICT = false;

const run = (byScenario: Record<string, string>, variants: Record<string, [string, string][]> = {}) => ({
  byScenario: Object.fromEntries(Object.entries(byScenario).map(([key, status]) => [key, { status }])),
  variants: Object.fromEntries(Object.entries(variants).map(([key, ways]) => [key, ways.map(([way, status]) => ({ way, key: `${key} · via ${way}`, status }))])),
});

describe('the status of a scenario over its ways of doing', () => {
  it('is the status of its one execution when it has no other way', () => {
    expect([scenarioStatusOf(REFUND, run({ [REFUND]: 'passed' })), scenarioStatusOf(REFUND, run({ [REFUND]: 'failed' }))]).toEqual(['passed', 'failed']);
  });

  it('fails when its default way passed and another way failed, as the run’s counts do', () => {
    const played = run({ [ORDER]: 'passed', [LEGACY]: 'failed' }, { [ORDER]: [['the legacy route', 'failed']] });

    expect(scenarioStatusOf(ORDER, played)).toBe('failed');
  });

  it('passes only when every way passed', () => {
    const played = run({ [ORDER]: 'passed', [LEGACY]: 'passed' }, { [ORDER]: [['the legacy route', 'passed']] });

    expect(scenarioStatusOf(ORDER, played)).toBe('passed');
  });

  it('fails when one way failed though the default way did not play to its end', () => {
    const played = run({ [ORDER]: 'skipped', [LEGACY]: 'failed' }, { [ORDER]: [['the legacy route', 'failed']] });

    expect(scenarioStatusOf(ORDER, played)).toBe('failed');
  });

  it('is told by the gravest status short of a failure, as the run’s counts are', () => {
    const played = run({ [ORDER]: 'passed', [LEGACY]: 'undefined' }, { [ORDER]: [['the legacy route', 'undefined']] });

    expect(scenarioStatusOf(ORDER, played)).toBe('undefined');
  });

  it('is unknown without a run, or for a scenario the run did not play', () => {
    expect([scenarioStatusOf(ORDER, null), scenarioStatusOf(ORDER, undefined), scenarioStatusOf(ORDER, run({ [REFUND]: 'passed' }))]).toEqual([undefined, undefined, undefined]);
  });
});

describe('the executions of a scenario that failed', () => {
  it('names the other way that failed, with the key of its own execution', () => {
    const played = run({ [ORDER]: 'passed', [LEGACY]: 'failed', [CART]: 'passed' }, { [ORDER]: [['the legacy route', 'failed'], ['the cart', 'passed']] });

    expect(failingExecutionsOf(ORDER, played, STRICT)).toEqual([{ way: 'the legacy route', key: LEGACY }]);
  });

  it('puts the default way first when it failed too', () => {
    const played = run({ [ORDER]: 'failed', [LEGACY]: 'failed' }, { [ORDER]: [['the legacy route', 'failed']] });

    expect(failingExecutionsOf(ORDER, played, STRICT)).toEqual([
      { way: null, key: ORDER },
      { way: 'the legacy route', key: LEGACY },
    ]);
  });

  it('is empty when every way passed, or without a run', () => {
    expect([failingExecutionsOf(REFUND, run({ [REFUND]: 'passed' }), STRICT), failingExecutionsOf(REFUND, null, STRICT)]).toEqual([[], []]);
  });
});

describe('the scenarios of a run that failed', () => {
  it('lists each scenario once, under its own key, whichever of its ways failed', () => {
    const played = run({ [ORDER]: 'passed', [LEGACY]: 'failed', [CART]: 'failed', [REFUND]: 'failed', 'a.feature:1|Passes': 'passed' }, { [ORDER]: [['the legacy route', 'failed'], ['the cart', 'failed']] });

    expect(failingScenariosOf(played, STRICT)).toEqual([
      { key: ORDER, failing: [{ way: 'the legacy route', key: LEGACY }, { way: 'the cart', key: CART }] },
      { key: REFUND, failing: [{ way: null, key: REFUND }] },
    ]);
  });

  it('lists none without a run', () => {
    expect(failingScenariosOf(null, STRICT)).toEqual([]);
  });
});

describe('the execution that tells a scenario', () => {
  it('is the default way when its status is the scenario’s', () => {
    expect(tellingExecutionOf(ORDER, run({ [ORDER]: 'failed', [LEGACY]: 'failed' }, { [ORDER]: [['the legacy route', 'failed']] }))).toEqual({ way: null, key: ORDER });
  });

  it('is the other way that ended worse, a way that stopped without failing among them', () => {
    expect(tellingExecutionOf(ORDER, run({ [ORDER]: 'passed', [LEGACY]: 'undefined' }, { [ORDER]: [['the legacy route', 'undefined']] }))).toEqual({ way: 'the legacy route', key: LEGACY });
  });

  it('is none without a run', () => {
    expect(tellingExecutionOf(ORDER, null)).toBeUndefined();
  });
});

describe('the executions of a model', () => {
  it('reads a run without executions as one that played nothing, and no run as none', () => {
    expect([executionsReadOf({}), executionsReadOf({ byScenario: null }), executionsReadOf(null)]).toEqual([{ byScenario: {} }, { byScenario: {} }, undefined]);
  });
});

describe('the executions of a scenario that fail the run', () => {
  it('count an ambiguous or undefined execution, and one to do only in strict mode, as the exit code does', () => {
    const played = (status: string) => run({ [ORDER]: 'passed', [LEGACY]: status }, { [ORDER]: [['the legacy route', status]] });

    expect([
      failingExecutionsOf(ORDER, played('ambiguous'), STRICT),
      failingExecutionsOf(ORDER, played('undefined'), STRICT),
      failingExecutionsOf(ORDER, played('pending'), STRICT),
      failingExecutionsOf(ORDER, played('pending'), NOT_STRICT),
      failingExecutionsOf(ORDER, played('skipped'), STRICT),
    ]).toEqual([[{ way: 'the legacy route', key: LEGACY }], [{ way: 'the legacy route', key: LEGACY }], [{ way: 'the legacy route', key: LEGACY }], [], []]);
  });
});
