import type { Incompleteness } from './incomplete-scenarios';

/** A scenario of several When, at its When too many, and that step's text when the analysis read it. */
export interface SeveralWhenPlace {
  readonly place: string;
  readonly text?: string;
}

/** Read from the judgement the report shows: check, the end of a run and the Incomplete view name the same scenarios. */
export function severalWhenPlacesOf(
  scenarios: readonly { readonly key: string; readonly feature: string }[],
  incompleteness: Pick<Incompleteness, 'scenarios'>,
): SeveralWhenPlace[] {
  const featureOf = new Map(scenarios.map((scenario) => [scenario.key, scenario.feature]));
  return incompleteness.scenarios.flatMap(({ key, problems }) =>
    problems
      .filter((problem) => problem.kind === 'severalActs')
      .map((problem) => ({ place: `${featureOf.get(key) ?? key}:${problem.line}`, ...(problem.text === undefined ? {} : { text: problem.text }) })),
  );
}
