import type { ApiSystem } from '../../analysis/phrases/operations';
import { operationDependency } from './dependency-outage';
import type { Dependency, ScenarioModel } from '../scenario-model';

export interface UnmockedReading {
  readonly unmockedQueries?: readonly { readonly operation: string }[];
}

/**
 * A query the act called and no mock answered is read all the same: the scenario depends on it without naming it.
 */
export function withUnmockedQueries(model: ScenarioModel, runs: readonly UnmockedReading[], apis: readonly ApiSystem[], isOutbound: (system: string) => boolean): ScenarioModel {
  const named = new Set(model.dependencies.flatMap((dependency) => (dependency.key === undefined ? [] : [dependency.key])));
  const called = new Set(runs.flatMap((run) => (run.unmockedQueries ?? []).map((call) => call.operation)));
  const unmocked = [...called].filter((key) => !named.has(key)).flatMap((key) => unmockedDependencyOf(key, apis, isOutbound));
  return unmocked.length === 0 ? model : { ...model, dependencies: [...model.dependencies, ...unmocked] };
}

function unmockedDependencyOf(key: string, apis: readonly ApiSystem[], isOutbound: (system: string) => boolean): Dependency[] {
  for (const api of apis) {
    const endpoint = api.endpoints.find((candidate) => candidate.key === key);
    if (endpoint === undefined) continue;
    const whole = { name: api.variable, system: api.system, family: api.family };
    return [{ ...operationDependency(whole, key, endpoint, { failing: false, emits: isOutbound(api.system) }), unmocked: true }];
  }
  return [];
}
