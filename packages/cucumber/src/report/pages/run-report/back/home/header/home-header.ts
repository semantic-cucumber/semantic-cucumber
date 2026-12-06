import { coverageTier } from '../coverage-tier';
import { scenarioTallyOf, type Execution, type ScenarioTally } from '../../../../../../model/facts/run/execution';
import type { HttpCoverage } from '../../../../../../model/judgements/project/coverage/http-coverage';
import type { Incompleteness } from '../../../../../../model/judgements/project/migration/incomplete-scenarios';
import type { Quality } from '../../../../../../model/judgements/project/migration/quality';
import { statusesSaid } from '../../../../../../model/facts/run/run-statuses';
import { scenariosFailingTheRun, statusFailsTheRun, summaryPlayedStrictly } from '../../../../../../model/judgements/project/run/run-failure';
import type { StackMatrix, StacksVerdict } from '../../../../../../model/judgements/project/run/stack-matrix';
import type { CoverageScore } from '../../../../../../model/judgements/project/synthesis';
import type { HomeGauge, HomeHeaderView, HomeTitle, LastRun, LastRunGauge, LastRunLink, LastRunStatus, SemanticGauge, StacksBanner } from './home-header-view';
import { createReportAddress } from '../../../../../shell/navigation/report-address';
import { catalogText, type CatalogText } from '../../../../../../support/view-text';
import { percentOf } from '../../../../../../model/judgements/project/coverage/percent';
import { failingScenariosOf } from '../../../../../../model/judgements/project/run/scenario-status';

export interface HomeHeaderFacts {
  readonly project: string | null;
  readonly synthesis: { readonly score?: CoverageScore };
  readonly http?: HttpCoverage | null;
  readonly incompleteness?: Incompleteness | null;
  readonly execution: Execution | null;
  readonly quality?: Quality | null;
  /** The branch of the run the server opened; a report written to a file names none. */
  readonly branch?: string;
  readonly ofThePlayedPart?: boolean;
}

export function homeHeaderOf(facts: HomeHeaderFacts): HomeHeaderView {
  return {
    title: titleOf(facts.project, facts.execution, facts.branch),
    stacksBanner: facts.execution?.matrix === undefined ? null : stacksBannerOf(facts.execution.matrix),
    gauges: gaugesOf(facts),
  };
}

function titleOf(project: string | null, execution: Execution | null, branch: string | undefined): HomeTitle | null {
  const branchSaid = branch === undefined ? [] : [catalogText('home.branch', { branch })];
  const scope = [...branchSaid, ...(execution === null || execution.matrix !== undefined ? [] : scopeOf(execution))];
  return project === null && scope.length === 0 ? null : { project: project ?? '', scope };
}

function scopeOf({ stacks, filter }: Execution): CatalogText[] {
  return [
    ...(stacks !== undefined && stacks.length > 0 ? [catalogText('home.stack', { stack: stacks.join(' · ') })] : []),
    ...(filter === undefined ? [] : [catalogText('home.filter', { tags: filter.tags, played: filter.played, declared: filter.declared })]),
  ];
}

function stacksBannerOf(matrix: StackMatrix): StacksBanner {
  const migrating = Object.keys(matrix.filters).length > 0;
  const lineOf = (stack: string): CatalogText | string => {
    const filter = matrix.filters[stack];
    const played = matrix.played[stack] ?? 0;
    if (filter !== undefined) return catalogText('home.banner.stackFiltered', { stack, tags: filter.tags, played, declared: filter.declared });
    return migrating ? catalogText('home.banner.stackWhole', { stack, count: played }) : stack;
  };
  return {
    migrating,
    title: catalogText(migrating ? 'home.banner.migrating' : 'home.banner.portability', { count: matrix.stacks.length }),
    stacks: matrix.stacks.map(lineOf),
    divergent: matrix.divergent.length > 0 ? catalogText('home.banner.divergent', { count: matrix.divergent.length }) : null,
  };
}

function gaugesOf({ synthesis, http, incompleteness, execution, quality, ofThePlayedPart }: HomeHeaderFacts): HomeGauge[] {
  const gauges: HomeGauge[] = [];
  if (synthesis.score !== undefined) gauges.push({ kind: 'cases', ...measured(synthesis.score.percent), fraction: catalogText('home.stat.casesFraction', { covered: synthesis.score.coveredCases, total: synthesis.score.totalCases }), gap: casesGapOf(synthesis.score) });
  // The use cases a part played may declare no route: a gauge of none would read as nothing covered.
  const routesToCount = ofThePlayedPart !== true || (http?.total ?? 0) > 0;
  if (http !== null && http !== undefined && routesToCount) gauges.push({ kind: 'routes', ...measured(http.percent), fraction: catalogText('home.stat.routesFraction', { covered: http.covered, total: http.total }), gap: routesGapOf(http) });
  if (incompleteness !== undefined && incompleteness !== null) gauges.push(semanticGaugeOf(incompleteness), lastRunGaugeOf(execution));
  else if (quality !== undefined && quality !== null) gauges.push({ kind: 'quality', ...measured(quality.percent) });
  return gauges;
}

const measured = (percent: number) => ({ percent, tier: coverageTier(percent) });

function casesGapOf(score: CoverageScore): CatalogText[] {
  if (score.writtenCases === undefined || score.writtenCases <= score.coveredCases) return [];
  return [
    catalogText('home.stat.written', { count: score.writtenCases }),
    ...(score.notPlayedCases > 0 ? [catalogText('home.stat.notPlayed', { count: score.notPlayedCases })] : []),
    ...(score.failedCases > 0 ? [catalogText('home.stat.failed', { count: score.failedCases })] : []),
  ];
}

function routesGapOf(http: HttpCoverage): CatalogText[] {
  if (http.attached === undefined) return writtenRoutesGapOf(http);
  if (http.attached <= http.covered) return [];
  const uncovered = http.attached - http.covered;
  const failed = http.failed ?? 0;
  return [
    catalogText('home.stat.routesAttached', { count: http.attached }),
    failed > 0 ? catalogText('home.stat.routesUncoveredFailed', { count: uncovered, failed }) : catalogText('home.stat.routesUncovered', { count: uncovered }),
  ];
}

function writtenRoutesGapOf(http: HttpCoverage): CatalogText[] {
  if (http.written === undefined || http.written <= http.covered) return [];
  return [catalogText('home.stat.routesWritten', { count: http.written }), ...partsSaid(http, ['notPlayed', 'failed'])];
}

const ROUTE_PART_KEYS = {
  notPlayed: 'home.stat.routesNotPlayed',
  failed: 'home.stat.routesFailed',
} as const;

function partsSaid(http: HttpCoverage, parts: readonly (keyof typeof ROUTE_PART_KEYS)[]): CatalogText[] {
  return parts.flatMap((part) => {
    const count = http[part] ?? 0;
    return count > 0 ? [catalogText(ROUTE_PART_KEYS[part], { count })] : [];
  });
}

function semanticGaugeOf({ semantic, total }: Incompleteness): SemanticGauge {
  const barPercent = total === 0 ? 0 : percentOf(semantic, total);
  return {
    kind: 'semantic',
    semantic,
    total,
    barPercent,
    tier: coverageTier(barPercent),
    incomplete: catalogText('home.stat.incomplete', { count: total - semantic }),
  };
}

const EXPLORER_ADDRESS = createReportAddress();

function lastRunGaugeOf(execution: Execution | null): LastRunGauge {
  if (execution === null) return { kind: 'lastRun', run: null };
  const verdict = execution.matrix?.verdict;
  const strict = summaryPlayedStrictly(execution.summary);
  if (verdict !== undefined) return { kind: 'lastRun', run: lastRunOnStacksOf(verdict, execution.matrix?.stacks.length ?? 0, strict) };
  const tally = scenarioTallyOf(execution.summary);
  return {
    kind: 'lastRun',
    run: {
      passed: tally.passed,
      total: tally.total,
      endedAt: execution.summary.endedAt ?? null,
      failing: scenariosFailingTheRun(tally, strict) > 0,
      statuses: [
        plainStatus(catalogText('home.run.passed', { count: tally.passed })),
        { said: catalogText('home.run.failed', { count: tally.failed }), failure: tally.failed > 0 },
        ...otherStatusesOf(tally, strict),
      ],
      opens: failuresLinkOf(execution, strict),
    },
  };
}

/** On one stack: the scenario that failed the run, opened in the Explorer, or the list of them when several did. */
// Counted on the scenarios the Failures view lists, not on the tally: a model frozen before the tally kept its statuses lumps them.
function failuresLinkOf(execution: Execution, strict: boolean): LastRunLink | null {
  const failing = failingScenariosOf(execution, strict);
  if (failing.length === 0) return null;
  const go = catalogText('home.run.seeFailures', { count: failing.length });
  if (failing.length === 1) {
    const [{ key, failing: executions }] = failing as [(typeof failing)[number]];
    const way = executions[0]!.way;
    return { href: EXPLORER_ADDRESS.write({ tab: 'explorer', explore: 'scenario', scenario: key.split('|')[0]!, ...(way === null ? {} : { way }) }), go };
  }
  return { href: EXPLORER_ADDRESS.write({ tab: 'explorer', explore: 'failures' }), go };
}

/** Over every stack, as the console says it: a scenario passes only if it passes on each, a failure names its stack. */
function lastRunOnStacksOf({ scenarios, endedAt, failedOn }: StacksVerdict, stacks: number, strict: boolean): LastRun {
  return {
    passed: scenarios.passed,
    total: scenarios.total,
    endedAt: endedAt ?? null,
    stacks,
    failing: scenariosFailingTheRun(scenarios, strict) > 0,
    statuses: [
      plainStatus(catalogText('home.run.passedEverywhere', { count: scenarios.passed })),
      ...(failedOn.length === 0
        ? [plainStatus(catalogText('home.run.failed', { count: 0 }))]
        : failedOn.map(({ stack, count }) => ({ said: catalogText('home.run.failedOn', { count, stack }), failure: true }))),
      ...otherStatusesOf(scenarios, strict),
    ],
    opens: { href: '#homeMatrixSec', go: null },
  };
}

function otherStatusesOf(tally: ScenarioTally, strict: boolean): LastRunStatus[] {
  return statusesSaid(tally).map(({ status, count }) => ({ said: catalogText(`home.run.${status}`, { count }), failure: statusFailsTheRun(status, strict) }));
}

function plainStatus(said: CatalogText): LastRunStatus {
  return { said, failure: false };
}
