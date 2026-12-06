import { scenarioKey } from '../../../../../src/vocabulary/scenario-identity';
import type { CheckResult } from '../../../../../src/model/check';
import type { ScenarioModel } from '../../../../../src/model/scenario-model';
import type { ScenarioRun } from '../../../../../src/model/facts/run/execution';

const FEATURE = 'test/integration/features/order/cancel.feature';

function orderScenario(name: string, line: number, acts: readonly string[]): ScenarioModel {
  return {
    feature: FEATURE,
    scenario: name,
    line,
    key: scenarioKey(FEATURE, line, name),
    actors: ['customer'],
    actions: ['Cancel an order'],
    outcomes: ['200'],
    entities: [],
    facts: [],
    roles: [],
    rolesExplicit: false,
    scope: [],
    scopeExplicit: false,
    scopeKind: null,
    authentications: [],
    writes: [],
    dependencies: [],
    gherkin: acts.map((text, index) => ({ text, role: 'action', semantic: true, line: line + 1 + index, operation: 'ActorPerforms' as const })),
  };
}

export const oneAct = orderScenario('the customer cancels an order', 1, ['the customer cancels the order']);
export const twoActs = orderScenario('cancelling twice changes nothing', 10, ['the customer cancels the order', 'the customer cancels the order again']);

/** A suite of two scenarios, the second with two When. */
export const severalWhenSuite = { models: [oneAct, twoActs], actions: [], featureFiles: 1, stepFiles: 0, editor: {} } as unknown as CheckResult;

export const passedRunOf = (model: ScenarioModel): ScenarioRun => ({ feature: model.feature, scenario: model.scenario, line: model.line, status: 'passed', durationMs: 1 });
