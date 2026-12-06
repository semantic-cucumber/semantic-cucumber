import type { StepOccurrence } from '../sources/feature-corpus';

/** Scenarios of several files that share a key: the report could only show them as one. */
export interface ScenarioCollision {
  readonly key: string;
  readonly features: readonly string[];
}

export function scenarioCollisions(occurrences: readonly StepOccurrence[]): ScenarioCollision[] {
  const featuresByKey = new Map<string, Set<string>>();
  for (const { key, feature } of occurrences) featuresByKey.set(key, (featuresByKey.get(key) ?? new Set()).add(feature));
  return [...featuresByKey]
    .filter(([, features]) => features.size > 1)
    .map(([key, features]) => ({ key, features: [...features].sort() }));
}
