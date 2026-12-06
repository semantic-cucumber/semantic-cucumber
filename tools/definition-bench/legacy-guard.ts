import { outcomeOf, type CucumberFeature, type ScenarioOutcome } from './trial-verdicts';

/**
 * - `kept`: every legacy scenario still passes;
 * - `broken`: one of them fails since the migration;
 * - `unguarded`: the report holds none of them.
 */
export type LegacyGuard =
  | { readonly verdict: 'kept' | 'unguarded'; readonly played: number }
  | { readonly verdict: 'broken'; readonly played: number; readonly failures: readonly ({ readonly scenario: string } & ScenarioOutcome)[] };

const GUARD_TAG = '@guards:';

/** The legacy suite of the report, judged as a whole: a migration must leave all of it green, not only what it touches. */
export function legacyGuard(report: readonly CucumberFeature[]): LegacyGuard {
  const guarding = report.flatMap((feature) => feature.elements ?? []).filter((scenario) => scenario.tags?.some((tag) => tag.name.startsWith(GUARD_TAG)));
  if (guarding.length === 0) return { verdict: 'unguarded', played: 0 };
  const failures = guarding.map((scenario) => ({ scenario: scenario.name, ...outcomeOf(scenario) })).filter((outcome) => outcome.status !== 'passed');
  return failures.length === 0 ? { verdict: 'kept', played: guarding.length } : { verdict: 'broken', played: guarding.length, failures };
}
