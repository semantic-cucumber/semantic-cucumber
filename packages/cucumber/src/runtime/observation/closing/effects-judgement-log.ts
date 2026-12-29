import type { EffectsNotJudged } from '../../../model/facts/run/execution';
import type { ScenarioIdentity } from '../../../vocabulary/scenario-identity';
import { forgetRecordsOf } from '../attempts/forget-records';

export interface ScenarioEffectsNotJudged extends ScenarioIdentity {
  readonly reason: EffectsNotJudged | undefined;
}

// On globalThis, as the execution log: the formatter and the hooks may load this module twice.
const STORE = Symbol.for('@semantic-cucumber/effects-not-judged');

function records(): ScenarioEffectsNotJudged[] {
  const host = globalThis as Record<symbol, unknown>;
  return (host[STORE] ??= [] as ScenarioEffectsNotJudged[]) as ScenarioEffectsNotJudged[];
}

/** One record a closing, the last one of a scenario telling its run: the rule that set it apart, or none. */
export const effectsJudgementLog = {
  record(scenario: ScenarioIdentity, reason: EffectsNotJudged | undefined): void {
    records().push({ feature: scenario.feature, line: scenario.line, scenario: scenario.scenario, reason });
  },
  snapshot(): readonly ScenarioEffectsNotJudged[] {
    return records();
  },
  forget(scenario: ScenarioIdentity): void {
    forgetRecordsOf(records(), scenario);
  },
  reset(): void {
    records().length = 0;
  },
};
