import type { Landmark } from '../../model/facts/run/execution';
import type { ScenarioIdentity } from '../../vocabulary/scenario-identity';

export interface ScenarioLandmarks extends ScenarioIdentity {
  readonly landmarks: readonly Landmark[];
}

// On globalThis, as the execution log: the formatter and the hooks may load this module twice.
const STORE = Symbol.for('@semantic-cucumber/landmarks');

function records(): ScenarioLandmarks[] {
  const host = globalThis as Record<symbol, unknown>;
  return (host[STORE] ??= [] as ScenarioLandmarks[]) as ScenarioLandmarks[];
}

/** The targets each scenario waited for without acting on them, kept beside its replay. */
export const landmarksLog = {
  record(scenario: ScenarioIdentity, landmarks: readonly Landmark[]): void {
    records().push({ feature: scenario.feature, line: scenario.line, scenario: scenario.scenario, landmarks });
  },
  snapshot(): readonly ScenarioLandmarks[] {
    return records();
  },
  reset(): void {
    records().length = 0;
  },
};
