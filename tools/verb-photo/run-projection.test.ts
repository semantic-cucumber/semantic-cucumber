import { describe, expect, it } from 'vitest';
import { boxOutputsOf, runChecks, verdictsOf } from './run-projection';

describe('runChecks', () => {
  it('keeps of a scenario run what its checks found: status, refusal, steps, and the systems of each kind of effect', () => {
    expect(
      runChecks({
        feature: 'a.feature',
        line: 3,
        scenario: 'A',
        status: 'failed',
        refusal: 'refused',
        steps: [{ text: 'x', status: 'failed' }],
        durationMs: 12,
        outboundCalls: [{ count: 2, operation: 'api:get' }],
        observedEffects: [{ systemKey: 'dom:list', change: { count: 1 } }, { systemKey: 'dom:list', change: { count: 2 } }],
        measuredUnchanged: ['db:b', 'db:a'],
        silentEffects: [{ systemKey: 'bus:x', change: { delta: 1 } }],
        screenReads: [{ systemKey: 'dom:panel' }],
      }),
    ).toEqual({
      scenario: 'A',
      status: 'failed',
      refusal: 'refused',
      steps: [{ text: 'x', status: 'failed' }],
      verified: ['dom:list'],
      unchanged: ['db:a', 'db:b'],
      silent: ['bus:x'],
      read: ['dom:panel'],
    });
  });

  it('leaves out what a run did not record', () => {
    expect(runChecks({ feature: 'a.feature', line: 3, scenario: 'A', status: 'passed' })).toEqual({ scenario: 'A', status: 'passed', verified: [], unchanged: [], silent: [], read: [] });
  });
});

describe('verdictsOf', () => {
  it('keys each fact of the report by its text and each incomplete scenario by its own key, so that a difference names them', () => {
    expect(
      verdictsOf(['case A · nominal: covered', 'right A · user: allowed'], {
        total: 2,
        counts: { unassertedEffect: 1 },
        scenarios: [{ key: 'a.feature:5|A', problems: [{ kind: 'unassertedEffect', detail: 'bus:x' }] }],
      }),
    ).toEqual({
      facts: { 'case A · nominal: covered': true, 'right A · user: allowed': true },
      incompleteness: { total: 2, counts: { unassertedEffect: 1 }, scenarios: { 'a.feature:5|A': [{ kind: 'unassertedEffect', detail: 'bus:x' }] } },
    });
  });
});

describe('boxOutputsOf', () => {
  it('gives, scenario by scenario, the state of each output tile the report draws', () => {
    const scenario = { key: 'account.feature:3|The addresses show', feature: 'account.feature', scenario: 'The addresses show', actions: [], actors: [], inputs: [], effects: [], absences: [], outcomes: [], failures: [], stateChanges: [{ system: 'dom:account::addresses', family: 'ui', label: 'Addresses' }] };
    const model = {
      scenarios: [scenario],
      execution: { byScenario: { 'account.feature:3|The addresses show': { status: 'passed', screenReads: [{ system: 'dom:account::addresses', samples: [] }] } } },
    };

    expect(boxOutputsOf(model as never)).toEqual({ 'account.feature:3|The addresses show': ['dom:account::addresses plain'] });
  });
});
