import { describe, expect, it } from 'vitest';
import { effectsScopeOf, type ScopedRun } from '../../../../../src/model/judgements/project/run/effects-scope';

const run = (scenario: string, line: number, extra: Partial<ScopedRun> = {}): ScopedRun => ({ feature: 'features/orders/place.feature', line, scenario, status: 'passed', ...extra });

describe('the scope of the findings on unverified effects', () => {
  it('counts every execution judged when none was set apart', () => {
    expect(effectsScopeOf([run('An order is placed', 3), run('An order is cancelled', 9)])).toEqual({ executions: 2, judged: 2, scenarios: 2, reasons: [] });
  });

  it('sets apart an execution that did not pass and one the closing set apart, and names each rule once, in the order it says them', () => {
    const scope = effectsScopeOf([
      run('An order is placed', 3),
      run('A confirmed order is shipped', 9, { effectsNotJudged: 'eventReceived' }),
      run('A cancelled order is not shipped', 15, { effectsNotJudged: 'eventReceived' }),
      run('An old order is billed', 21, { effectsNotJudged: 'formerStep' }),
      run('An order is refunded', 27, { status: 'failed' }),
    ]);

    expect(scope).toEqual({ executions: 5, judged: 1, scenarios: 5, reasons: ['notPassed', 'eventReceived', 'formerStep'] });
  });

  // It stopped before its checks: whatever the closing said of it, it is its failure that set it apart.
  it('reads a failed execution as not passed even when the closing set it apart too', () => {
    expect(effectsScopeOf([run('A confirmed order is shipped', 9, { status: 'failed', effectsNotJudged: 'eventReceived' })]).reasons).toEqual(['notPassed']);
  });

  it('counts the executions of a scenario played by two ways of doing, and one scenario', () => {
    const scope = effectsScopeOf([run('An order is placed', 3), run('An order is placed · via the legacy route', 3), run('An order is cancelled', 9)]);

    expect(scope).toMatchObject({ executions: 3, judged: 3, scenarios: 2 });
  });

  it('reads the reference stack only: the same scenario on another stack is not another execution', () => {
    const scope = effectsScopeOf([run('An order is placed', 3, { stack: 'mysql + kafka' }), run('An order is placed', 3, { stack: 'postgres + rabbit' })]);

    expect(scope).toMatchObject({ executions: 1, scenarios: 1 });
  });
});
