
import { referenceKeyOf, type ScenarioRun } from '../../../facts/run/execution';

/**
 * Where a migration stands, told by the suite itself: a stack played without its filter,
 * each scenario marked or not by the stack's expression.
 */
export interface MigrationProgress {
  /** The expression that marks a migrated scenario — the corpus's own tag. */
  readonly tags: string;
  /** The stacks moved to, combined — `postgres + rabbit`; undefined when the runs do not say. */
  readonly stack?: string;
  /** How many scenarios are marked, of how many played. */
  readonly marked: number;
  readonly total: number;
  /** Marked, and failing on the new stack: what was migrated broke. The run fails. */
  readonly regressions: readonly string[];
  /** Not marked, and passing already: the tag can be added. */
  readonly ready: readonly string[];
  /** Not marked, and failing: not migrated yet, as expected. */
  readonly pending: readonly string[];
}

/** The scenarios of a run played with `--all-scenarios`, by scenario key; undefined for any other run. */
export function migrationProgress(runs: readonly ScenarioRun[]): MigrationProgress | undefined {
  const tags = runs.find((run) => run.migration !== undefined)?.migration?.tags;
  if (tags === undefined) return undefined;

  // A scenario passes only if each of its ways does: a variant is the same scenario, played otherwise.
  const scenarios = new Map<string, { marked: boolean; passed: boolean }>();
  for (const run of runs) {
    if (run.migration === undefined) continue;
    const key = referenceKeyOf(run);
    const known = scenarios.get(key);
    const passed = run.status === 'passed';
    scenarios.set(key, { marked: run.migration.marked, passed: (known?.passed ?? true) && passed });
  }

  const keys = (marked: boolean, passed: boolean): string[] =>
    [...scenarios].filter(([, scenario]) => scenario.marked === marked && scenario.passed === passed).map(([key]) => key);
  const stack = runs.find((run) => run.stack !== undefined)?.stack;
  return {
    tags,
    ...(stack === undefined ? {} : { stack }),
    marked: [...scenarios.values()].filter((scenario) => scenario.marked).length,
    total: scenarios.size,
    regressions: keys(true, false),
    ready: keys(false, true),
    pending: keys(false, false),
  };
}

/**
 * A run with `--all-scenarios` fails on a regression, a marked scenario that fails, or on a hook failed outside every
 * scenario. An unmarked scenario that fails is not migrated yet: expected.
 */
export function stackMoveFails(progress: MigrationProgress | undefined, testRunHookFailed: boolean): boolean {
  return progress === undefined || testRunHookFailed || progress.regressions.length > 0;
}
