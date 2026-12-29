import { describe, expect, it } from 'vitest';
import { buildExecution, type ScenarioRun } from '../../../../../../src/model/facts/run/execution';
import { holeEffectKeyOf } from '../../../../../../src/model/judgements/project/migration/use-case-holes';
import { unverifiedEffectCount, unverifiedEffectsByUseCaseOf, useCasesOfTheModel } from '../../../../../../src/model/judgements/project/run/gaps/unverified-effects-by-use-case';
import { scenarioKey } from '../../../../../../src/vocabulary/scenario-identity';

const FEATURE = 'test/features/ordering/cancel-order.feature';
const audit = { system: 'db:audit.events', change: 'created', samples: [] };

const played = (scenario: string, line: number, effects: { silentEffects?: unknown[]; observedEffects?: unknown[] } = {}): ScenarioRun =>
  ({ feature: FEATURE, line, scenario, status: 'passed', durationMs: 1, ...effects }) as unknown as ScenarioRun;
const cancelling = (scenario: string, line: number) => ({ key: scenarioKey(FEATURE, line, scenario), feature: FEATURE, scenario, actions: ['Cancel an order'], outcomes: ['200'], gherkin: [] });

function judged(runs: readonly ScenarioRun[], scenariosWithOneAct: readonly ReturnType<typeof cancelling>[], scenariosOfSeveralActs: readonly ReturnType<typeof cancelling>[] = []) {
  const found = unverifiedEffectsByUseCaseOf(runs, { scenariosWithOneAct, scenariosOfSeveralActs, execution: buildExecution(runs) }, () => 'by default');
  return {
    holes: found.holes.map((holes) => ({ action: holes.action, effects: holes.gaps.map(holeEffectKeyOf) })),
    effects: unverifiedEffectCount(found),
    checkedElsewhere: found.checkedElsewhere.map((gap) => gap.scenario),
    severalUseCases: found.severalUseCases.map((gap) => gap.scenario),
    unsorted: found.unsorted.map((gap) => gap.scenario),
  };
}

describe('the unchecked effects counted by use case', () => {
  it('counts once an effect left unchecked in every scenario of its use case, however many leave it, and lists none of them apart', () => {
    const runs = [played('Alice cancels an order', 3, { silentEffects: [audit] }), played('Bob cancels an order', 9, { silentEffects: [audit] })];

    expect(judged(runs, [cancelling('Alice cancels an order', 3), cancelling('Bob cancels an order', 9)])).toEqual({
      holes: [{ action: 'Cancel an order', effects: ['db:audit.events'] }],
      effects: 1,
      checkedElsewhere: [],
      severalUseCases: [],
      unsorted: [],
    });
  });

  it('lists apart a scenario whose effect another scenario of its use case checks, without a hole', () => {
    const runs = [played('Alice cancels an order', 3, { silentEffects: [audit] }), played('Bob cancels an order', 9, { observedEffects: [audit] })];

    expect(judged(runs, [cancelling('Alice cancels an order', 3), cancelling('Bob cancels an order', 9)])).toEqual({
      holes: [],
      effects: 0,
      checkedElsewhere: ['Alice cancels an order'],
      severalUseCases: [],
      unsorted: [],
    });
  });

  it('lists apart a scenario whose Whens play several use cases, its effects the hole of none', () => {
    const runs = [played('Alice cancels then reorders', 3, { silentEffects: [audit] })];

    expect(judged(runs, [], [cancelling('Alice cancels then reorders', 3)])).toEqual({ holes: [], effects: 0, checkedElsewhere: [], severalUseCases: ['Alice cancels then reorders'], unsorted: [] });
  });

  it('counts the effect only another way of doing left, as the hole of the use case', () => {
    const runs = [played('Alice cancels an order', 3), played('Alice cancels an order · via the legacy route', 3, { silentEffects: [audit] })];

    expect(judged(runs, [cancelling('Alice cancels an order', 3)])).toMatchObject({ holes: [{ action: 'Cancel an order', effects: ['db:audit.events'] }], checkedElsewhere: [] });
  });

  it('names a scenario both under the hole it produces and apart for the effect another scenario of its use case checks', () => {
    const refunds = { system: 'db:shop.refunds', change: 'created', samples: [] };
    const runs = [played('Alice cancels an order', 3, { silentEffects: [audit, refunds] }), played('Bob refunds an order', 9, { observedEffects: [refunds] })];

    expect(judged(runs, [cancelling('Alice cancels an order', 3), cancelling('Bob refunds an order', 9)])).toMatchObject({
      holes: [{ action: 'Cancel an order', effects: ['db:audit.events'] }],
      checkedElsewhere: ['Alice cancels an order'],
    });
  });

  it('leaves as the run found it a scenario the model no longer knows, never in a group it may not belong to', () => {
    const runs = [played('A scenario renamed since', 3, { silentEffects: [audit] })];

    expect(judged(runs, [cancelling('Alice cancels an order', 3)])).toEqual({ holes: [], effects: 0, checkedElsewhere: [], severalUseCases: [], unsorted: ['A scenario renamed since'] });
  });

  it('leaves as the run found it an effect only a scenario that failed before its checks would have checked', () => {
    const checkingTheAudit = { text: 'the audit holds an event', role: 'outcome', semantic: true, systems: [{ key: 'db:audit.events', family: 'db', reading: 'change' }] };
    const runs = [played('Alice cancels an order', 3, { silentEffects: [audit] }), { ...played('Bob cancels an order', 9), status: 'failed' } as ScenarioRun];
    const auditorWhoChecks = { ...cancelling('Bob cancels an order', 9), gherkin: [checkingTheAudit] as never[] };

    expect(judged(runs, [cancelling('Alice cancels an order', 3), auditorWhoChecks])).toMatchObject({ holes: [], checkedElsewhere: [], unsorted: ['Alice cancels an order'] });
  });
});

describe('an effect another way of doing of the same scenario checks', () => {
  it('stays as the run found it, since no other scenario of the use case checks it', () => {
    const runs = [played('Alice cancels an order', 3, { silentEffects: [audit] }), played('Alice cancels an order · via the legacy route', 3, { observedEffects: [audit] })];

    expect(judged(runs, [cancelling('Alice cancels an order', 3)])).toMatchObject({ holes: [], checkedElsewhere: [], unsorted: ['Alice cancels an order'] });
  });
});

describe('the use cases a model gives the end of the run and check', () => {
  const known = { scenariosWithOneAct: [cancelling('Alice cancels an order', 3)], execution: buildExecution([]) };

  it('gives none on a front, whose report shows its effects scenario by scenario', () => {
    expect(useCasesOfTheModel({ ...known, pages: [{ kind: 'page', route: '/cart' }] })).toBeUndefined();
  });

  it('gives none to a model without a run', () => {
    expect(useCasesOfTheModel({ scenariosWithOneAct: known.scenariosWithOneAct })).toBeUndefined();
  });

  it('gives those of a back, no scenario of several acts when the model names none', () => {
    expect(useCasesOfTheModel({ ...known, pages: [] })).toEqual({ ...known, scenariosOfSeveralActs: [] });
  });
});
