import type { Execution, ScenarioStatus } from '../../../facts/run/execution';
import type { StepWays } from '../../../scenario-model';

/** One run of a way: the scenario it played in, the run's own key, and how it ended. */
export interface WayRun {
  readonly scenario: string;
  /** The scenario's key — where the report opens it. */
  readonly scenarioKey: string;
  /** The run's key: the scenario's own for the default way, its variant's for another. */
  readonly key: string;
  readonly status?: ScenarioStatus;
  /** A refusal ended its When before the way was played through. */
  readonly cutShort?: true;
}

/** A way of doing a step, and the runs that exercised it. */
export interface WayRuns {
  readonly way: string;
  readonly isDefault: boolean;
  readonly runs: readonly WayRun[];
}

/** A step with several ways of doing, each with its runs. */
export interface WayCoverage {
  readonly step: string;
  readonly ways: readonly WayRuns[];
}

/** The name of a scenario's default way: that of each step with ways, joined; empty when no step names one. */
export function defaultWaysOf(gherkin: readonly { readonly ways?: Pick<StepWays, 'ways'> }[]): string {
  return [...new Set(gherkin.flatMap((step) => (step.ways === undefined ? [] : [step.ways.ways[0] ?? ''])))].join(' · ');
}

/** The name of each scenario's default way, by its key: what a gap seen in that way only is said with. */
export function defaultWayByScenario(scenarios: readonly { readonly key: string; readonly gherkin?: readonly { readonly ways?: Pick<StepWays, 'ways'> }[] }[]): (scenarioKey: string) => string {
  const byKey = new Map(scenarios.map((scenario) => [scenario.key, defaultWaysOf(scenario.gherkin ?? [])]));
  return (scenarioKey) => byKey.get(scenarioKey) ?? '';
}

/** One run of a scenario, by the way it played, whether it passed and whether it shows the gap. */
export interface WayShowing {
  readonly way: string;
  readonly passed: boolean;
  readonly shows: boolean;
}

/** The ways a gap showed in, when another way of the scenario did not show it; none when every way did. */
export function waysOfAPartialGap(runs: readonly WayShowing[]): readonly string[] {
  // A run that failed without the gap stopped before it could be read: it shows neither the gap nor its absence.
  const readable = runs.filter((run) => run.passed || run.shows);
  const showing = readable.filter((run) => run.shows).map((run) => run.way);
  return showing.length === readable.length ? [] : showing;
}

/** A run a scenario played: its own under the scenario's key, or a variant's under its own. */
export interface PlayedWay<Variant> {
  readonly key: string;
  readonly variant?: Variant;
}

/** The runs a scenario played: its own, then each variant replaying it with another way of doing, in the order of the run. */
export function playedWaysOf<Variant extends { readonly key: string }>(scenarioKey: string, variants: Readonly<Record<string, readonly Variant[]>> | undefined): PlayedWay<Variant>[] {
  return [{ key: scenarioKey }, ...(variants?.[scenarioKey] ?? []).map((variant) => ({ key: variant.key, variant }))];
}

interface ScenarioWithSteps {
  readonly key: string;
  readonly feature: string;
  readonly scenario: string;
  readonly gherkin?: readonly { readonly ways?: StepWays }[];
}

/**
 * Per step, which ways were exercised and how: the default way in every scenario using the step,
 * every other way in the variants that replayed one of those scenarios with it. A way no run
 * exercised has no runs — declared, never proven.
 */
export function wayCoverage(scenarios: readonly ScenarioWithSteps[], execution: Execution | null): WayCoverage[] {
  const byStep = new Map<string, { ways: readonly string[]; scenarios: ScenarioWithSteps[] }>();
  for (const scenario of scenarios) {
    for (const step of scenario.gherkin ?? []) {
      if (step.ways === undefined) continue;
      const entry = byStep.get(step.ways.step) ?? { ways: step.ways.ways, scenarios: [] };
      if (!entry.scenarios.includes(scenario)) entry.scenarios.push(scenario);
      byStep.set(step.ways.step, entry);
    }
  }
  return [...byStep].map(([step, { ways, scenarios: using }]) => ({
    step,
    ways: ways.map((way, index) => ({
      way,
      isDefault: index === 0,
      runs: using.flatMap((scenario) => runsOf(scenario, step, way, index === 0, execution)),
    })),
  }));
}

function runsOf(scenario: ScenarioWithSteps, step: string, way: string, isDefault: boolean, execution: Execution | null): WayRun[] {
  const key = scenario.key;
  const cutShortOf = (run: { readonly cutWaySteps?: readonly string[] } | undefined): { readonly cutShort?: true } =>
    run?.cutWaySteps?.includes(step) === true ? { cutShort: true } : {};
  if (isDefault) {
    const played = execution?.byScenario[key];
    return [{ scenario: scenario.scenario, scenarioKey: key, key, ...(played === undefined ? {} : { status: played.status }), ...cutShortOf(played) }];
  }
  return playedWaysOf(key, execution?.variants).flatMap(({ key: runKey, variant }) =>
    variant?.way === way ? [{ scenario: scenario.scenario, scenarioKey: key, key: runKey, status: variant.status, ...cutShortOf(variant) }] : [],
  );
}
