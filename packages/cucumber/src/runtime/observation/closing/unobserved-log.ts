import type { Unobserved } from '../../../model/facts/run/observed-run';
import type { ScenarioIdentity } from '../../../vocabulary/scenario-identity';
import { forgetRecordsOf } from '../attempts/forget-records';

export interface ScenarioUnobservedSystems extends ScenarioIdentity {
  readonly unobserved: readonly Unobserved[];
}

// On globalThis, as the execution log: the formatter and the hooks may load this module twice.
const STORE = Symbol.for('@semantic-cucumber/unobserved');

function records(): ScenarioUnobservedSystems[] {
  const host = globalThis as Record<symbol, unknown>;
  return (host[STORE] ??= [] as ScenarioUnobservedSystems[]) as ScenarioUnobservedSystems[];
}

/** What each scenario could not see of its systems: said at the end of the run, and by its report. */
export const unobservedLog = {
  /**
   * Beside what is known of the scenario already: a channel may be refused and a bus late in the same one. Each system
   * once: a view built in a step is built again by every scenario, and each would carry those of all the others.
   */
  record(scenario: ScenarioIdentity, unobserved: readonly Unobserved[]): void {
    if (unobserved.length === 0) return;
    const known = records().filter((record) => isOf(record, scenario)).flatMap((record) => record.unobserved);
    forgetRecordsOf(records(), scenario);
    records().push({ feature: scenario.feature, line: scenario.line, scenario: scenario.scenario, unobserved: eachSystemOnce([...known, ...unobserved]) });
  },
  snapshot(): readonly ScenarioUnobservedSystems[] {
    return records();
  },
  forget(scenario: ScenarioIdentity): void {
    forgetRecordsOf(records(), scenario);
  },
  reset(): void {
    records().length = 0;
  },
};

function eachSystemOnce(unobserved: readonly Unobserved[]): Unobserved[] {
  const kept = new Map<string, Unobserved>();
  for (const fact of unobserved) if (!kept.has(`${fact.reason}|${fact.system}`)) kept.set(`${fact.reason}|${fact.system}`, fact);
  return [...kept.values()];
}

function isOf(record: ScenarioIdentity, scenario: ScenarioIdentity): boolean {
  return record.feature === scenario.feature && record.line === scenario.line && record.scenario === scenario.scenario;
}
