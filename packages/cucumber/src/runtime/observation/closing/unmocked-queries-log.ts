import type { UnmockedQuery } from '../../../model/facts/run/observed-run';
import type { ScenarioIdentity } from '../../../vocabulary/scenario-identity';
import { forgetRecordsOf } from '../attempts/forget-records';

export interface ScenarioUnmockedQueries extends ScenarioIdentity {
  readonly queries: readonly UnmockedQuery[];
}

// On globalThis, as the execution log: the formatter and the hooks may load this module twice.
const STORE = Symbol.for('@semantic-cucumber/unmocked-queries');

function records(): ScenarioUnmockedQueries[] {
  const host = globalThis as Record<symbol, unknown>;
  return (host[STORE] ??= [] as ScenarioUnmockedQueries[]) as ScenarioUnmockedQueries[];
}

export const unmockedQueriesLog = {
  record(scenario: ScenarioIdentity, queries: readonly UnmockedQuery[]): void {
    records().push({ feature: scenario.feature, line: scenario.line, scenario: scenario.scenario, queries });
  },
  snapshot(): readonly ScenarioUnmockedQueries[] {
    return records();
  },
  forget(scenario: ScenarioIdentity): void {
    forgetRecordsOf(records(), scenario);
  },
  reset(): void {
    records().length = 0;
  },
};
