import type { ScenarioEntry, ScenarioInput } from '../facts/project/scenarios';
import type { GherkinSystem } from '../scenario-model';

export type InputRole = 'prepared' | 'verified';

export type InputOperations = Pick<ScenarioInput, 'ops' | 'keys' | 'downOps' | 'preparedOps'>;

/** A model may hold no step: nothing then says which operation a Then reads. */
export type ScenarioSteps = Partial<Pick<ScenarioEntry, 'gherkin'>>;

export function preparedOperationsOf({ ops, downOps, preparedOps }: InputOperations): readonly string[] {
  return preparedOps ?? ops.filter((operation) => !(downOps ?? []).includes(operation));
}

export function rolesOfInput(input: InputOperations, steps: NonNullable<ScenarioSteps['gherkin']> = []): readonly InputRole[] {
  const namedSystems = steps.flatMap((step) => step.systems ?? []).filter((system) => !system.absent);
  const keysRead = keysOf(namedSystems.filter(hasReading));
  const keysPutInPlace = keysOf(namedSystems.filter((system) => !hasReading(system)));
  const keyOf = (operation: string) => input.keys?.[operation];
  const operationKeys = input.ops.map(keyOf);
  const isPrepared = preparedOperationsOf(input).map(keyOf).some((key) => key === undefined || !keysRead.has(key) || keysPutInPlace.has(key));
  const isVerified = operationKeys.some((key) => key !== undefined && keysRead.has(key));
  return [...(isPrepared ? (['prepared'] as const) : []), ...(isVerified ? (['verified'] as const) : [])];
}

function hasReading(system: GherkinSystem): boolean {
  return system.reading !== undefined;
}

function keysOf(systems: readonly GherkinSystem[]): ReadonlySet<string> {
  return new Set(systems.map((system) => system.key));
}
