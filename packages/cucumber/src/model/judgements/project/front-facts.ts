import type { PageDeclaration } from '../../../analysis/declarations/pages';
import type { ScenarioEntry } from '../../facts/project/scenarios';
import type { ScenarioRun } from '../../facts/run/execution';
import { buildPages, type PageCapture, type PageEntry } from '../../facts/project/pages';
import { buildActionCoverage, LAYOUT_ROUTE, type ActionCoverage, type CoveragePage } from './coverage/action-coverage';
import { pageRunsOf } from './scenario-entries';

/** What the report keeps of a front's pages: each with the scenarios that went through it, and the actions tested on it. */
export function frontFactsOf(
  declarations: readonly PageDeclaration[],
  scenarios: readonly ScenarioEntry[],
  runs: readonly ScenarioRun[],
): { readonly pages: readonly PageEntry[]; readonly actionCoverage: ActionCoverage | null } {
  const pageRuns = pageRunsOf(runs, scenarios);
  const pages = buildPages(declarations, scenarios.map((scenario) => ({ key: scenario.key, journey: scenario.journey ?? [] })), pageRuns);
  return { pages, actionCoverage: actionCoverageOf(scopedPagesOf(declarations, runs), pageRuns, pages) };
}

function actionCoverageOf(declarations: readonly CoveragePage[], pageRuns: ReturnType<typeof pageRunsOf>, pages: readonly PageEntry[]): ActionCoverage | null {
  if (pageRuns.length === 0 || !declarations.some((page) => page.kind === 'page')) return null;
  const captures = new Map(pages.flatMap((page): [string, PageCapture][] => (page.route !== undefined && page.capture !== undefined ? [[page.route, page.capture]] : [])));
  return buildActionCoverage(declarations, pageRuns, captures);
}

export function scopedPagesOf(declarations: readonly PageDeclaration[], runs: readonly Pick<ScenarioRun, 'pageScopes'>[]): CoveragePage[] {
  const recorded = runs.find((run) => run.pageScopes !== undefined)?.pageScopes ?? [];
  return declarations.map((page) => {
    const route = page.kind === 'layout' ? LAYOUT_ROUTE : page.route;
    const scope = recorded.find((candidate) => candidate.route === route);
    if (scope === undefined) return page;
    return { ...page, scope: 'wholeScreen' in scope ? { wholeScreen: true as const } : { roots: scope.roots } };
  });
}
