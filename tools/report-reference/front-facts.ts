import type { ReportModel } from '../../packages/cucumber/src/model/judgements/project/model';
import type { ActionCoverage, PageAction, PageActionCoverage } from '../../packages/cucumber/src/model/judgements/project/coverage/action-coverage';
import type { PageEntry } from '../../packages/cucumber/src/model/facts/project/pages';

/** What a front's report shows of its pages and of the actions tests touched on them, one fact per line. */
export function frontFacts(model: ReportModel): string[] {
  return [...(model.pages ?? []).flatMap(pageFacts), ...inventoryFacts(model.actionCoverage ?? null)];
}

function pageFacts(page: PageEntry): string[] {
  const subject = page.variable;
  return [
    `page ${subject} · ${page.route ?? page.kind} crossed by ${page.scenarios.length}`,
    ...(page.elements ?? []).map((element) => `page-element ${subject} · ${element.key} reached by ${element.scenarios.length}`),
  ];
}

function inventoryFacts(coverage: ActionCoverage | null): string[] {
  if (coverage === null) return [];
  return [
    ...coverage.pages.flatMap(inventoryPageFacts),
    ...coverage.toStrengthen.map((route, rank) => `inventory-strengthen ${rank + 1} · ${route}`),
    ...coverage.neverEnabled.map((action) => `inventory-never-enabled ${action.route} · ${actionLabel(action)}`),
    ...coverage.seenOnlyDisabled.map((action) => `inventory-seen-only-disabled ${action.route} · ${actionLabel(action)}`),
    ...coverage.neverShown.map((element) => `inventory-never-shown ${element.route}.${element.key}`),
    ...coverage.scopesNotFound.map((scope) => `inventory-scope-not-found ${scope.route} · ${scope.roots.join(', ')}`),
    ...coverage.inShadow.map((page) => `inventory-in-shadow ${page.route} · ${page.count}`),
    `inventory-count measuredScenarios · ${coverage.measuredScenarios}`,
    `inventory-count unmeasuredScenarios · ${coverage.unmeasuredScenarios}`,
    `inventory-count untracedGestures · ${coverage.untracedGestures}`,
  ];
}

function inventoryPageFacts(page: PageActionCoverage): string[] {
  return [
    `inventory-page ${page.route} · ${page.touched} of ${page.total} touched${useCasesLabel(page.useCases)}`,
    ...page.actions.map((action) => `inventory ${page.route} · ${actionLabel(action)}: ${useLabel(action)}`),
  ];
}

function actionLabel(action: Pick<PageAction, 'role' | 'name' | 'container'> & Partial<Pick<PageAction, 'copies' | 'structure'>>): string {
  const container = action.container === undefined ? '' : ` in ${action.container}`;
  if (action.copies !== undefined && action.copies > 1) return `${action.role}${container} ×${action.copies} at ${action.structure ?? '?'}`;
  // Two unnamed actions apart would make one fact: the set of facts keeps one line of two equal ones.
  if (action.name === '') return `${action.role}${container} without a name at ${action.structure ?? '?'}`;
  return `${action.role}${container} "${action.name}"`;
}

function useLabel(action: PageAction): string {
  const touched = action.touched ? `touched by ${action.scenarios.length}` : 'untouched';
  const declared = action.declaredAs !== undefined ? `declared as ${action.declaredAs.route}.${action.declaredAs.key}` : action.declared ? 'declared' : 'undeclared';
  return `${touched}, ${declared}${useCasesLabel(action.useCases)}`;
}

function useCasesLabel(useCases: readonly string[]): string {
  return useCases.length === 0 ? '' : `, use cases ${[...useCases].sort().join(', ')}`;
}
