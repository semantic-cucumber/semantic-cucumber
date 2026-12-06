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
