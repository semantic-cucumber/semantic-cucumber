import { scenarioKey, type ScenarioIdentity } from '../../../vocabulary/scenario-identity';

export function forgetRecordsOf(store: ScenarioIdentity[], scenario: ScenarioIdentity): void {
  const key = scenarioKey(scenario.feature, scenario.line, scenario.scenario);
  const kept = store.filter((record) => scenarioKey(record.feature, record.line, record.scenario) !== key);
  store.splice(0, store.length, ...kept);
}
