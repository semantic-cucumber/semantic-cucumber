import type { SuitePlayed } from '../../../../configuration/project/run-filter';

export interface PlayedScenarios {
  readonly played: number;
  readonly total: number;
}

export interface PlayedGlimpse {
  readonly scenarios?: readonly { readonly key?: unknown }[] | null;
  readonly execution?: { readonly byScenario?: Readonly<Record<string, unknown>> | null; readonly suitePlayed?: SuitePlayed } | null;
}

/** How many of the scenarios the analysis knows a frozen model's run played; none known without a run. */
export function playedScenariosOf(model: PlayedGlimpse): PlayedScenarios | undefined {
  const byScenario = model.execution?.byScenario;
  if (byScenario === undefined || byScenario === null) return undefined;
  const scenarios = model.scenarios ?? [];
  const played = scenarios.filter((scenario) => typeof scenario.key === 'string' && Object.hasOwn(byScenario, scenario.key)).length;
  return { played, total: scenarios.length };
}

export interface Interruption {
  readonly started: number;
  readonly total: number;
}

/**
 * The scenarios of its run Cucumber started, when it stopped before some, at a failure under fail-fast; none when it
 * started them all. Read on what each run wrote of itself, never on an option nor on a count of skipped scenarios.
 */
export function interruptionOf(model: PlayedGlimpse): Interruption | undefined {
  const byScenario = model.execution?.byScenario;
  if (byScenario === undefined || byScenario === null) return undefined;
  const ofTheRun = (model.scenarios ?? []).flatMap((scenario) => (typeof scenario.key === 'string' && Object.hasOwn(byScenario, scenario.key) ? [byScenario[scenario.key] as { readonly notStarted?: true }] : []));
  const started = ofTheRun.filter((run) => run.notStarted !== true).length;
  return started === ofTheRun.length ? undefined : { started, total: ofTheRun.length };
}

/** Whether the run of a model stands for the whole suite: it played it all, and Cucumber did not stop it. */
export function playedTheWholeSuite(model: PlayedGlimpse): boolean {
  return !playedPartOfTheSuite(model) && interruptionOf(model) === undefined;
}

/**
 * Whether the run of a model played part of the suite: what the run wrote of itself, a part chosen by hand or the
 * share of a narrower stack. Never a count of its scenarios, which told partial the whole run of a project that
 * always leaves some out. A run that wrote nothing of itself is taken whole.
 */
export function playedPartOfTheSuite(model: PlayedGlimpse): boolean {
  const said = model.execution?.suitePlayed;
  return said === 'part' || said === 'narrowerStack';
}
