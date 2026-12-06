import { describe, expect, it } from 'vitest';
import { buildScenarios } from '../../../../../../../../src/model/facts/project/scenarios';
import { buildSystemEntries } from '../../../../../../../../src/report/pages/run-report/back/explorer/screens/systems/system-view';
import { systemsShownDown } from '../../../../../../../../src/model/dependencies/dependency-outage';
import { scenarioKey } from '../../../../../../../../src/vocabulary/scenario-identity';
import type { ScenarioModel } from '../../../../../../../../src/model/scenario-model';

function model(line: number, dependencies: ScenarioModel['dependencies']): ScenarioModel {
  return {
    feature: 'orders/ship.feature',
    scenario: `S${line}`,
    line,
    key: scenarioKey('orders/ship.feature', line, `S${line}`),
    actors: [],
    actions: [],
    outcomes: [],
    entities: [],
    facts: [],
    roles: [],
    rolesExplicit: false,
    scope: [],
    scopeExplicit: false,
    scopeKind: null,
    authentications: [],
    writes: [],
    dependencies,
  };
}

const models = [
  model(3, [
    { name: 'customers.readOrder', system: 'customers', failing: true, role: 'read' },
    { name: 'mailbox', system: 'mail:outbox', family: 'mail', failing: false, role: 'written' },
  ]),
  model(9, [
    { name: 'customers.readOrder', system: 'customers', failing: false, role: 'read' },
    { name: 'mailbox', system: 'mail:outbox', family: 'mail', failing: true, role: 'written' },
  ]),
  model(15, [
    { name: 'stock.reserve', system: 'stock', failing: true, role: 'read-written' },
    { name: 'shippingDb', system: 'db:shipping', family: 'database', failing: false },
  ]),
];

describe('the failures the Systems view counts', () => {
  it('are, for each system, the scenarios whose dependency on it the model plays failing', () => {
    const scenarios = buildScenarios(models, () => 'orders').map((scenario) => ({ ...scenario, failures: systemsShownDown(scenario) }));
    const entries = buildSystemEntries({ scenarios, thirdParties: [], seededOf: () => [] });
    const failingOf = (system: string): string[] =>
      models.filter((scenario) => scenario.dependencies.some((dependency) => dependency.system === system && dependency.failing)).map((scenario) => scenario.key);

    for (const system of ['customers', 'mail:outbox', 'stock', 'db:shipping']) {
      expect([...(entries.find((entry) => entry.name === system)?.failingKeys ?? [])].sort()).toEqual(failingOf(system).sort());
    }
  });
});
