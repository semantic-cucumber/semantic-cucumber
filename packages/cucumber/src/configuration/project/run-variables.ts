import type { HistoryStack, SuitePlayed } from './run-filter';
import {
  DECLARED_SCENARIOS_ENVIRONMENT_VARIABLE,
  FILTER_ENVIRONMENT_VARIABLE,
  MIGRATION_ENVIRONMENT_VARIABLE,
  runFilterOf,
  STACK_ENVIRONMENT_VARIABLE,
  type RunFilter,
} from './run-stacks';

const OBSERVE_ENVIRONMENT_VARIABLE = 'SEMANTIC_CUCUMBER_OBSERVE';
const NOT_STRICT_ENVIRONMENT_VARIABLE = 'SEMANTIC_CUCUMBER_NOT_STRICT';
const WAYS_PLAYED_ENVIRONMENT_VARIABLE = 'SEMANTIC_CUCUMBER_WAYS_PLAYED';

const REPORT_ENVIRONMENT_VARIABLE = 'SEMANTIC_CUCUMBER_REPORT';

/** Set by the server on a run its page starts: each scenario is streamed to that page's console. */
export const LIVE_SCENARIOS_VARIABLE = 'SEMANTIC_CUCUMBER_LIVE_SCENARIOS';

// The matrix alone speaks to the user's server: a stack's page, confided, would stand there for the matrix's.
export const STACK_OF_A_MATRIX_VARIABLE = 'SEMANTIC_CUCUMBER_STACK_OF_A_MATRIX';

export function playsAStackOfAMatrix(environment: NodeJS.ProcessEnv): boolean {
  return environment[STACK_OF_A_MATRIX_VARIABLE] === '1';
}

// Set as the environment comes down: scenarios that end after it ran against services going away, and prove nothing.
const RUN_STOPPED_VARIABLE = 'SEMANTIC_CUCUMBER_RUN_STOPPED';

export function markRunStopped(environment: NodeJS.ProcessEnv): void {
  environment[RUN_STOPPED_VARIABLE] = '1';
}

export function clearRunStopped(environment: NodeJS.ProcessEnv): void {
  delete environment[RUN_STOPPED_VARIABLE];
}

export function isRunStopped(environment: NodeJS.ProcessEnv): boolean {
  return environment[RUN_STOPPED_VARIABLE] === '1';
}

/** What `run` alone knows of the report the formatter writes: its arguments, its stack, what it analyses. */
export interface RunReportFacts {
  readonly partial: boolean;
  /** What the run plays of the suite; none under a Cucumber profile, which the formatter reads from what was played. */
  readonly suitePlayed?: SuitePlayed;
  /** A partial run writing where the suite's model lives: that model is kept, no other is written. */
  readonly keepsSuiteModel: boolean;
  /** The run writes where the suite's model lives: an interrupted run keeps that model too. */
  readonly suiteModelHere: boolean;
  readonly history?: HistoryStack;
  readonly features?: string;
  readonly steps?: string;
  readonly routes?: string;
  readonly routesExclude?: string;
}

export function writeReportFacts(environment: NodeJS.ProcessEnv, facts: RunReportFacts): void {
  environment[REPORT_ENVIRONMENT_VARIABLE] = JSON.stringify(facts);
}

/**
 * None under the project's own command. Taken, not read: a Cucumber the suite starts itself would inherit them, and
 * write its report as this run does.
 */
export function takeReportFacts(environment: NodeJS.ProcessEnv): RunReportFacts | undefined {
  const written = environment[REPORT_ENVIRONMENT_VARIABLE];
  delete environment[REPORT_ENVIRONMENT_VARIABLE];
  return written === undefined ? undefined : (JSON.parse(written) as RunReportFacts);
}

/** What `run` hands to the suite it plays, through the environment: the suite runs in the same process or a child. */
export interface RunVariables {
  readonly stack?: string;
  readonly filter?: RunFilter;
  /** With `--all-scenarios`: the stack's expression, which marks the scenarios already migrated. */
  readonly migration?: string;
  readonly observe: boolean;
  readonly notStrict?: true;
  /** Set by `run` alone, which plays each way of doing declared by `.via`: Cucumber started otherwise plays the default one. */
  readonly waysPlayed?: true;
}

/** A key given is written, or cleared when undefined; a key left out is left alone. */
export type RunVariablesChange = { readonly [Name in keyof RunVariables]?: RunVariables[Name] | undefined };

export function writeRunVariables(environment: NodeJS.ProcessEnv, change: RunVariablesChange): void {
  if ('stack' in change) setOrClear(environment, STACK_ENVIRONMENT_VARIABLE, change.stack);
  if ('filter' in change) {
    setOrClear(environment, FILTER_ENVIRONMENT_VARIABLE, change.filter?.tags);
    setOrClear(environment, DECLARED_SCENARIOS_ENVIRONMENT_VARIABLE, change.filter === undefined ? undefined : String(change.filter.declared));
  }
  if ('migration' in change) setOrClear(environment, MIGRATION_ENVIRONMENT_VARIABLE, change.migration);
  if ('observe' in change) setOrClear(environment, OBSERVE_ENVIRONMENT_VARIABLE, change.observe === true ? '1' : undefined);
  if ('notStrict' in change) setOrClear(environment, NOT_STRICT_ENVIRONMENT_VARIABLE, change.notStrict === true ? '1' : undefined);
  if ('waysPlayed' in change) setOrClear(environment, WAYS_PLAYED_ENVIRONMENT_VARIABLE, change.waysPlayed === true ? '1' : undefined);
}

export function readRunVariables(environment: NodeJS.ProcessEnv): RunVariables {
  const stack = environment[STACK_ENVIRONMENT_VARIABLE];
  const filter = runFilterOf(environment[FILTER_ENVIRONMENT_VARIABLE], environment[DECLARED_SCENARIOS_ENVIRONMENT_VARIABLE]);
  const migration = environment[MIGRATION_ENVIRONMENT_VARIABLE];
  return {
    ...(stack !== undefined ? { stack } : {}),
    ...(filter !== undefined ? { filter } : {}),
    ...(migration !== undefined ? { migration } : {}),
    observe: environment[OBSERVE_ENVIRONMENT_VARIABLE] === '1',
    ...(environment[NOT_STRICT_ENVIRONMENT_VARIABLE] === '1' ? { notStrict: true as const } : {}),
    ...(environment[WAYS_PLAYED_ENVIRONMENT_VARIABLE] === '1' ? { waysPlayed: true as const } : {}),
  };
}

function setOrClear(environment: NodeJS.ProcessEnv, name: string, value: string | undefined): void {
  if (value === undefined) delete environment[name];
  else environment[name] = value;
}
