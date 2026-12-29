
import { gravestStatusOf } from '../../../facts/run/run-statuses';
import { latestEndOf, referenceKeyOf, scenarioTally, scenarioTallyOf, type ScenarioRun, type ScenarioStatus, type ScenarioTally } from '../../../facts/run/execution';
import type { RunFilter } from '../../../../configuration/project/run-stacks';

/** What follows a scenario's name for its run on a stack other than the reference — its own key. */
const STACK_MARK = ' · on ';

/** Told by the stacks the run played: a scenario may be named `Buy a book · on sale`. */
export function isOfAnotherStack(key: string, stacks: readonly string[]): boolean {
  return withoutStack(key, stacks) !== key;
}

/** The key of the same scenario on the stack of reference. */
export function withoutStack(key: string, stacks: readonly string[]): string {
  const marked = stacks.map((stack) => `${STACK_MARK}${stack}`).find((mark) => key.endsWith(mark));
  return marked === undefined ? key : key.slice(0, -marked.length);
}

/**
 * The suite played on several stacks, side by side: what each scenario did on each stack,
 * and where they disagree. The divergences are what the portability of the tests makes visible —
 * the order of messages, case, the types a driver hands back, from one engine to the next.
 */
export interface StackMatrix {
  /** In the order they played: the first is the reference whose runs the rest of the report shows. */
  readonly stacks: readonly string[];
  /** Scenario key → stack → its status there; a stack absent from a row did not play it (its filter). */
  readonly scenarios: Readonly<Record<string, Readonly<Record<string, ScenarioStatus>>>>;
  /** Played on several stacks, passing on some and not on others. */
  readonly divergent: readonly string[];
  /** How many scenarios each stack played. */
  readonly played: Readonly<Record<string, number>>;
  /** The tag filter of each filtered stack: a stack listed here plays only part of the suite — a migration. */
  readonly filters: Readonly<Record<string, RunFilter>>;
  /** The run over every stack, as the console tells it: a scenario passes only if it passes on each. Absent from a model frozen before it. */
  readonly verdict?: StacksVerdict;
  /** The expected cases each stack proved: the same expected cases on every stack, proved by its own runs. */
  readonly coverage?: Readonly<Record<string, { readonly covered: number; readonly total: number }>>;
}

export interface StacksVerdict {
  readonly scenarios: ScenarioTally;
  /** The end of the last stack: the end of the run. */
  readonly endedAt?: number;
  /** The stacks a scenario failed on, in the order they played. */
  readonly failedOn: readonly { readonly stack: string; readonly count: number }[];
}

/** The last run as every screen counts it: over every stack when it played on several, as the console does. */
export function lastRunTallyOf(summary: Parameters<typeof scenarioTallyOf>[0], matrix?: { readonly verdict?: StacksVerdict } | null): ScenarioTally {
  return matrix?.verdict?.scenarios ?? scenarioTallyOf(summary);
}

/** What tells when a model's run ended: a run on several stacks details its first one, and its matrix covers them all. */
export interface EndedExecution {
  readonly summary?: { readonly endedAt?: number } | null;
  readonly matrix?: { readonly verdict?: Pick<StacksVerdict, 'endedAt'> } | null;
}

/** When the run ended, over every stack it played: the date its run file bears too. */
export function runEndOf(execution: EndedExecution | null | undefined): number | undefined {
  return execution?.matrix?.verdict?.endedAt ?? execution?.summary?.endedAt;
}

/** The stacks the runs played on, in the order they played; one entry for a run on a single stack. */
function stacksOf(runs: readonly Pick<ScenarioRun, 'stack'>[]): string[] {
  return [...new Set(runs.flatMap((run) => (run.stack === undefined ? [] : [run.stack])))];
}

/** The matrix of a `--stack all` run; undefined when the runs played on one stack or none. */
export function stackMatrix(runs: readonly ScenarioRun[]): StackMatrix | undefined {
  const stacks = stacksOf(runs);
  if (stacks.length < 2) return undefined;

  const scenarios: Record<string, Record<string, ScenarioStatus>> = {};
  for (const run of runs) {
    if (run.stack === undefined) continue;
    const key = referenceKeyOf(run);
    const row = (scenarios[key] ??= {});
    // A scenario passes on a stack only if each of its ways does.
    const known = row[run.stack];
    row[run.stack] = known === undefined ? run.status : gravestStatusOf([known, run.status]);
  }

  const divergent = Object.keys(scenarios).filter((key) => {
    const statuses = Object.values(scenarios[key] ?? {});
    return statuses.some((status) => status === 'passed') && statuses.some((status) => status !== 'passed');
  });
  const played = Object.fromEntries(stacks.map((stack) => [stack, Object.values(scenarios).filter((row) => row[stack] !== undefined).length]));
  const filters: Record<string, RunFilter> = {};
  for (const run of runs) {
    if (run.stack !== undefined && run.filter !== undefined) filters[run.stack] ??= run.filter;
  }
  return { stacks, scenarios, divergent, played, filters, verdict: stacksVerdictOf(runs, stacks, scenarios) };
}

function stacksVerdictOf(runs: readonly ScenarioRun[], stacks: readonly string[], scenarios: StackMatrix['scenarios']): StacksVerdict {
  const end = latestEndOf(runs);
  const failedOn = stacks
    .map((stack) => ({ stack, count: Object.values(scenarios).filter((row) => row[stack] === 'failed').length }))
    .filter(({ count }) => count > 0);
  return { scenarios: scenarioTally(runs.filter((run) => run.stack !== undefined)), ...(end === undefined ? {} : { endedAt: end }), failedOn };
}

/** The name of a scenario's run on a stack other than the reference: the report opens it under that name. */
export function onStack(scenario: string, stack: string): string {
  return `${scenario}${STACK_MARK}${stack}`;
}

/**
 * The runs of the stacks other than the reference, each under its own name, so that the scenario
 * view can show a scenario as it went on each stack — a divergence is read on the stack that failed.
 */
export function otherStackRuns(runs: readonly ScenarioRun[]): ScenarioRun[] {
  const [reference, ...others] = stacksOf(runs);
  if (reference === undefined || others.length === 0) return [];
  return runs
    .filter((run) => run.stack !== undefined && run.stack !== reference)
    .map((run) => ({ ...run, scenario: onStack(run.scenario, run.stack as string) }));
}

/**
 * The runs the report details: those of the first stack. A scenario played on two stacks is one
 * scenario with two outcomes, not two scenarios — the matrix holds the other outcomes.
 */
export function referenceRuns<Run extends Pick<ScenarioRun, 'stack'>>(runs: readonly Run[]): readonly Run[] {
  const [reference, ...others] = stacksOf(runs);
  if (reference === undefined || others.length === 0) return runs;
  return runs.filter((run) => run.stack === reference);
}
