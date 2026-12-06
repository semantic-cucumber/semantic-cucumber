import { boxStageOf, type BoxScenario } from '../../packages/cucumber/src/report/pages/run-report/back/explorer/screens/scenario/box/box-stage';
import { boxContextOf, runOfScenario, type BoxModel } from '../../packages/cucumber/src/report/pages/run-report/back/explorer/screens/scenario/box/box-reading';
import { runKeyOf } from '../../packages/cucumber/src/vocabulary/scenario-identity';

interface RecordedRun {
  readonly feature: string;
  readonly line: number;
  readonly scenario: string;
  readonly status: string;
  readonly refusal?: unknown;
  readonly steps?: unknown;
  readonly observedEffects?: readonly { readonly systemKey: string }[];
  readonly measuredUnchanged?: readonly string[];
  readonly silentEffects?: readonly { readonly systemKey: string }[];
  readonly screenReads?: readonly { readonly systemKey: string }[];
}

export interface RunChecks {
  readonly scenario: string;
  readonly status: string;
  readonly refusal?: unknown;
  readonly steps?: unknown;
  readonly verified: readonly string[];
  readonly unchanged: readonly string[];
  readonly silent: readonly string[];
  readonly read: readonly string[];
}

/**
 * What the checks of a scenario found, without what the application did on its own: how often a front calls its
 * API, or in which order, changes from one run to the next, and no verb decides it.
 */
export function runChecks(run: RecordedRun): RunChecks {
  return {
    scenario: run.scenario,
    status: run.status,
    ...(run.refusal === undefined ? {} : { refusal: run.refusal }),
    ...(run.steps === undefined ? {} : { steps: run.steps }),
    verified: systemsOf((run.observedEffects ?? []).map((effect) => effect.systemKey)),
    unchanged: systemsOf(run.measuredUnchanged ?? []),
    silent: systemsOf((run.silentEffects ?? []).map((effect) => effect.systemKey)),
    read: systemsOf((run.screenReads ?? []).map((effect) => effect.systemKey)),
  };
}

function systemsOf(keys: readonly string[]): string[] {
  return [...new Set(keys)].sort();
}

interface Incompleteness {
  readonly scenarios: readonly { readonly key: string; readonly problems: unknown }[];
}

/** What the report judges of a run: the facts the net of the reference reads, and what each scenario leaves incomplete. */
export function verdictsOf(facts: readonly string[], incompleteness: Incompleteness): { readonly facts: Record<string, true>; readonly incompleteness: unknown } {
  return {
    facts: Object.fromEntries(facts.map((fact) => [fact, true])),
    incompleteness: { ...incompleteness, scenarios: Object.fromEntries(incompleteness.scenarios.map((scenario) => [scenario.key, scenario.problems])) },
  };
}

/**
 * The state of each output tile the report's Box draws, scenario by scenario: drawn by the view from the judged model,
 * so that an output wrongly said « not produced » is seen though no verdict changes.
 */
export function boxOutputsOf(model: BoxModel & { readonly scenarios: readonly BoxScenario[] }): Record<string, string[]> {
  const context = boxContextOf(model, model, true);
  return Object.fromEntries(
    model.scenarios.map((scenario) => [
      runKeyOf(scenario),
      boxStageOf(scenario, runOfScenario(scenario, model), context).outputs.map((tile) => `${tile.system} ${tile.kind === 'tile' ? tile.state : tile.kind}`),
    ]),
  );
}
