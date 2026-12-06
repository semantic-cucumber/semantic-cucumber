import type { IncompleteScenario, IncompletenessKind, JudgedCorpus } from './incomplete-scenarios';

/** In the order they come after the use cases: what is to fix first, then what is merely set apart. */
export const SCENARIO_GROUPS = ['noUseCase', 'undefinedStep', 'severalActs', 'otherScenarios', 'gesturesOnly'] as const;
export type ScenarioGroup = (typeof SCENARIO_GROUPS)[number];

const GROUPS_OF_THE_INCOMPLETE_VIEW: readonly (IncompletenessKind & ScenarioGroup)[] = ['noUseCase', 'undefinedStep', 'severalActs'];

interface GroupedScenario {
  readonly key: string;
  readonly actions?: readonly string[];
}

/**
 * The groups each scenario sits in beside the use cases it plays. A group named like a problem of the incomplete view
 * holds exactly the scenarios it flags, so that both screens list the same ones; a scenario playing no use case that it
 * does not flag is set apart, as gestures on a front and among the other scenarios on a back.
 */
export function scenarioGroupsOf(
  scenarios: readonly GroupedScenario[],
  declaredUseCases: readonly string[],
  incomplete: readonly IncompleteScenario[],
  corpus: JudgedCorpus,
): ReadonlyMap<string, readonly ScenarioGroup[]> {
  const declared = new Set(declaredUseCases);
  const problemsOf = new Map(incomplete.map((scenario) => [scenario.key, new Set(scenario.problems.map((problem) => problem.kind))]));
  return new Map(
    scenarios.map((scenario) => {
      const problems = problemsOf.get(scenario.key) ?? new Set<IncompletenessKind>();
      const flagged = GROUPS_OF_THE_INCOMPLETE_VIEW.filter((kind) => problems.has(kind));
      const playsUseCase = (scenario.actions ?? []).some((action) => declared.has(action));
      const setApart: ScenarioGroup[] = playsUseCase || flagged.length > 0 ? [] : [corpus.front ? 'gesturesOnly' : 'otherScenarios'];
      return [scenario.key, [...flagged, ...setApart]];
    }),
  );
}
