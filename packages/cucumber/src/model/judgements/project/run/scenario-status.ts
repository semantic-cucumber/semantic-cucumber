import type { ScenarioStatus } from '../../../facts/run/execution';
import { gravestStatusOf, gravityOf } from '../../../facts/run/run-statuses';
import { statusFailsTheRun } from './run-failure';

type VariantRead = { readonly way: string; readonly key: string; readonly status: string };

/** A run as the status of its scenarios reads it, a back's or a front's: each execution under its key, and the variants that replayed a scenario. */
export interface ExecutionsRead {
  readonly byScenario: Readonly<Record<string, { readonly status?: string } | undefined>>;
  readonly variants?: Readonly<Record<string, readonly VariantRead[] | undefined>>;
}

/** One execution of a scenario: its default way (`way` null) or another, under the key of its own run. */
export interface ScenarioExecution {
  readonly way: string | null;
  readonly key: string;
}

export interface FailingScenario {
  readonly key: string;
  readonly failing: readonly ScenarioExecution[];
}

/** The executions of a model whose run may hold none, as the status of its scenarios reads them. */
export function executionsReadOf(
  execution: { readonly byScenario?: ExecutionsRead['byScenario'] | null; readonly variants?: ExecutionsRead['variants'] } | null | undefined,
): ExecutionsRead | undefined {
  if (!execution) return undefined;
  return { byScenario: execution.byScenario ?? {}, ...(execution.variants ? { variants: execution.variants } : {}) };
}

function executionsOf(key: string, execution: ExecutionsRead): (ScenarioExecution & { readonly status: ScenarioStatus })[] {
  const byDefault = execution.byScenario[key]?.status;
  const variants = (execution.variants?.[key] ?? []).map((variant) => ({ way: variant.way, key: variant.key, status: variant.status as ScenarioStatus }));
  return byDefault === undefined ? variants : [{ way: null, key, status: byDefault as ScenarioStatus }, ...variants];
}

/** A scenario is told by the gravest of its executions, every way of doing it counted, as the run's counts tell it. */
export function scenarioStatusOf(key: string, execution: ExecutionsRead | null | undefined): ScenarioStatus | undefined {
  if (!execution) return undefined;
  const statuses = executionsOf(key, execution).map(({ status }) => status);
  return statuses.length === 0 ? undefined : gravestStatusOf(statuses);
}

/** The execution whose status is the scenario's, its default way first: the one to open and to quote. */
export function tellingExecutionOf(key: string, execution: ExecutionsRead | null | undefined): ScenarioExecution | undefined {
  const status = scenarioStatusOf(key, execution);
  const telling = status === undefined ? undefined : executionsOf(key, execution!).find((candidate) => candidate.status === status);
  return telling === undefined ? undefined : { way: telling.way, key: telling.key };
}

/** The executions of a scenario that fail the run, as its exit code tells them, the gravest first and the default way first among equals. */
export function failingExecutionsOf(key: string, execution: ExecutionsRead | null | undefined, strict: boolean): readonly ScenarioExecution[] {
  if (!execution) return [];
  return executionsOf(key, execution)
    .filter(({ status }) => statusFailsTheRun(status, strict))
    .sort((left, right) => gravityOf(left.status) - gravityOf(right.status))
    .map(({ way, key: executionKey }) => ({ way, key: executionKey }));
}

/** The keys of the scenarios a run played, each once: a variant's execution is filed under its scenario. */
export function scenarioKeysOf(execution: ExecutionsRead): readonly string[] {
  const variantKeys = new Set(Object.values(execution.variants ?? {}).flatMap((variants) => (variants ?? []).map(({ key }) => key)));
  return Object.keys(execution.byScenario).filter((key) => !variantKeys.has(key));
}

/** The scenarios of a run one execution of which fails the run, each once under its own key. */
export function failingScenariosOf(execution: ExecutionsRead | null | undefined, strict: boolean): readonly FailingScenario[] {
  if (!execution) return [];
  return scenarioKeysOf(execution)
    .map((key) => ({ key, failing: failingExecutionsOf(key, execution, strict) }))
    .filter(({ failing }) => failing.length > 0);
}

// A scenario failing the run by its default way opens on it, whose bar shows the other ways: naming them beside it would say only they did.
export function failingWaysToName(failing: readonly ScenarioExecution[]): readonly string[] {
  return failing[0]?.way === null ? [] : failing.flatMap(({ way }) => (way === null ? [] : [way]));
}
