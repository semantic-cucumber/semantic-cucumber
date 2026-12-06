import { NO_DOMAIN } from '../../../../../../../analysis/sources/feature-domains';
import {
  INCOMPLETENESS_FAMILIES,
  type Incompleteness,
  type IncompletenessFamily,
  type IncompletenessKind,
  type ScenarioProblem,
} from '../../../../../../../model/judgements/project/migration/incomplete-scenarios';
import { KIND_FAMILIES } from './incomplete-list';

const RUN_KINDS: readonly IncompletenessKind[] = INCOMPLETENESS_FAMILIES.testGaps;

export type IncompleteOrder = 'problemsDesc' | 'problemsAsc' | 'densityDesc' | 'densityAsc';

export interface IncompleteScenarioReading {
  readonly key: string;
  readonly label: string;
  readonly feature: string;
  readonly line: number;
  readonly domain: string;
  readonly steps: number;
}

export interface IncompleteRow {
  readonly key: string;
  readonly name: string;
  readonly feature: string;
  readonly line: number;
  readonly domain: string;
  readonly steps: number;
  readonly problems: readonly ScenarioProblem[];
}

export interface DomainGroup {
  readonly domain: string;
  readonly rows: readonly IncompleteRow[];
  readonly problems: number;
  readonly steps: number;
  readonly density: number;
}

interface OnLine {
  readonly line?: number;
}

export type ProblemStep<Step, Problem> = Step & { readonly background: boolean; readonly problems: readonly Problem[] };

export interface ScenarioWithProblems<Step, Problem> {
  readonly steps: readonly ProblemStep<Step, Problem>[];
  readonly onTitle: readonly Problem[];
}

export interface ShownKind {
  readonly kind: IncompletenessKind;
  readonly count: number;
  readonly needsRun: boolean;
}

export interface ShownFamily {
  readonly family: IncompletenessFamily;
  readonly count: number;
  readonly kinds: readonly ShownKind[];
}

/** Each incomplete scenario at its place, by domain, file and line; its problems in the order of their lines. */
export function incompleteRows(incompleteness: Incompleteness, scenarios: readonly IncompleteScenarioReading[]): IncompleteRow[] {
  const byKey = new Map(scenarios.map((scenario) => [scenario.key, scenario]));
  return incompleteness.scenarios
    .flatMap(({ key, problems }) => {
      const scenario = byKey.get(key);
      if (scenario === undefined) return [];
      const ordered = [...problems].sort((left, right) => left.line - right.line);
      return [{ key, name: scenario.label, feature: scenario.feature, line: scenario.line, domain: scenario.domain, steps: scenario.steps, problems: ordered }];
    })
    .sort((left, right) => left.domain.localeCompare(right.domain) || left.feature.localeCompare(right.feature) || left.line - right.line);
}

export function filterIncomplete(rows: readonly IncompleteRow[], kinds: readonly IncompletenessKind[] | undefined): IncompleteRow[] {
  return kinds === undefined ? [...rows] : rows.filter((row) => row.problems.some((problem) => kinds.includes(problem.kind)));
}

/**
 * The incomplete scenarios by domain, counted on the kinds filtered. The domains follow the order chosen; their
 * scenarios always follow their problems, since the density of a short scenario would weigh too much.
 */
export function domainGroups(
  rows: readonly IncompleteRow[],
  scenarios: readonly IncompleteScenarioReading[],
  kinds: readonly IncompletenessKind[] | undefined,
  order: IncompleteOrder,
): DomainGroup[] {
  const direction = order.endsWith('Asc') ? 1 : -1;
  const problemsOf = (row: IncompleteRow) => row.problems.filter((problem) => kinds === undefined || kinds.includes(problem.kind)).length;
  const stepsOf = (domain: string) => scenarios.filter((scenario) => scenario.domain === domain).reduce((sum, scenario) => sum + scenario.steps, 0);
  const shown = filterIncomplete(rows, kinds);
  const domains = [...new Set(shown.map((row) => row.domain))];
  const groups = domains.map((domain) => {
    const own = shown
      .filter((row) => row.domain === domain)
      .sort((left, right) => direction * (problemsOf(left) - problemsOf(right)) || left.feature.localeCompare(right.feature) || left.line - right.line);
    const problems = own.reduce((sum, row) => sum + problemsOf(row), 0);
    const steps = stepsOf(domain);
    return { domain, rows: own, problems, steps, density: steps === 0 ? 0 : problems / steps };
  });
  const measure = (group: DomainGroup) => (order.startsWith('density') ? group.density : group.problems);
  return groups.sort(
    (left, right) =>
      Number(left.domain === NO_DOMAIN) - Number(right.domain === NO_DOMAIN) ||
      direction * (measure(left) - measure(right)) ||
      left.domain.localeCompare(right.domain),
  );
}

/** Each step of the scenario with the problems at its line; a problem no step carries goes on the title. */
export function stepsWithProblems<Step extends OnLine, Problem extends OnLine>(
  gherkin: readonly Step[],
  problems: readonly Problem[],
  scenarioLine: number,
): ScenarioWithProblems<Step, Problem> {
  const lines = new Set(gherkin.map((step) => step.line));
  return {
    steps: gherkin.map((step) => ({
      ...step,
      background: step.line !== undefined && step.line < scenarioLine,
      problems: problems.filter((problem) => problem.line === step.line),
    })),
    onTitle: problems.filter((problem) => !lines.has(problem.line)),
  };
}

/** The kinds some scenario has, in the order of the counts, those of the run only when a run measured them. */
export function shownKinds(incompleteness: Incompleteness): ShownKind[] {
  return (Object.keys(incompleteness.counts) as IncompletenessKind[]).flatMap((kind) => {
    const needsRun = RUN_KINDS.includes(kind);
    const count = incompleteness.counts[kind];
    return count === 0 || (needsRun && !incompleteness.measuredWithRun) ? [] : [{ kind, count, needsRun }];
  });
}

/** The families some scenario has, each scenario counted once, with their kinds shown. */
export function shownFamilies(incompleteness: Incompleteness): ShownFamily[] {
  const kinds = shownKinds(incompleteness);
  return (Object.entries(KIND_FAMILIES) as [IncompletenessFamily, readonly IncompletenessKind[]][]).flatMap(([family, ranged]) => {
    const own = ranged.flatMap((kind) => kinds.filter((shown) => shown.kind === kind));
    if (own.length === 0) return [];
    const count = incompleteness.scenarios.filter(({ problems }) => problems.some((problem) => own.some((shown) => shown.kind === problem.kind))).length;
    return [{ family, count, kinds: own }];
  });
}
