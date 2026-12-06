import type { ResolvedStack } from '../../../../configuration/project/run-stacks';
import { runVariables } from '../../environment/run-environment';

const COMPOSE_PROJECT_VARIABLE = 'COMPOSE_PROJECT_NAME';

export interface ProcessVariablesFacts {
  /** The environment as the shell exported it, before any run of this process set its own. */
  readonly exported: Readonly<Record<string, string | undefined>>;
  readonly declared: Readonly<Record<string, string>>;
  readonly stack?: ResolvedStack;
  readonly composeNamesItself: boolean;
  /** The name the run gives the Compose project when nothing else names it. */
  readonly composeProjectName: string;
}

export interface ProcessVariables {
  /** The run's own variables, without the stack's label or the Compose name: what a kept environment records. */
  readonly values: Readonly<Record<string, string>>;
  readonly set: Readonly<Record<string, string>>;
  readonly unset: readonly string[];
  /** The declared defaults an exported variable replaced, to say so once. */
  readonly overridden: readonly string[];
}

/**
 * What a run sets in its process: `up` and `down` read the variables there, and so does the suite. A run started
 * again from the served report shares the process with the previous one, hence what is cleared.
 */
export function runProcessVariables(facts: ProcessVariablesFacts): ProcessVariables {
  const variables = runVariables(facts.exported, facts.declared, facts.stack?.vars);
  const set: Record<string, string> = { ...variables.values };
  const unset: string[] = [];
  // Left to Compose, the name is the folder's: two suites cloned as `integration-tests` shared their containers.
  if (facts.exported[COMPOSE_PROJECT_VARIABLE] === undefined) {
    if (facts.composeNamesItself) unset.push(COMPOSE_PROJECT_VARIABLE);
    else set[COMPOSE_PROJECT_VARIABLE] = facts.composeProjectName;
  }
  return {
    values: variables.values,
    set,
    unset,
    overridden: variables.overridden,
  };
}

export function applyProcessVariables(environment: NodeJS.ProcessEnv, variables: ProcessVariables): void {
  for (const [name, value] of Object.entries(variables.set)) environment[name] = value;
  for (const name of variables.unset) delete environment[name];
}
