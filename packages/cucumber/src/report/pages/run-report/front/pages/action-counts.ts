import { listed, type CatalogText, type Listed } from '../../../../../support/view-text';
import type { ActionCount } from '../../../../../model/judgements/project/coverage/action-coverage';

export interface CountedActions {
  readonly declared: ActionCount;
  readonly undeclared: ActionCount;
}

export interface ActionCountLine {
  readonly text: CatalogText;
  readonly hint: CatalogText;
}

// Never added where one page is read: the second count rests on groupings and says it is an estimate. A count of no action is left out.
export function actionCountLinesOf(counted: CountedActions | undefined): ActionCountLine[] {
  if (counted === undefined) return [];
  const lines: ActionCountLine[] = [
    { text: { key: 'front.page.declaredTouched', params: { ...counted.declared } }, hint: { key: 'front.page.declaredTouchedHint' } },
    { text: { key: 'front.page.undeclaredTouched', params: { ...counted.undeclared } }, hint: { key: 'front.page.estimatedHint' } },
  ];
  return lines.filter((_, at) => (at === 0 ? counted.declared.total : counted.undeclared.total) > 0);
}

// Where one figure adds the two counts to compare pages, what it adds is said on hover.
export function actionBreakdownOf(counted: CountedActions): Listed | null {
  const parts: CatalogText[] = [
    ...(counted.declared.total > 0 ? [{ key: 'front.actions.breakdownDeclared' as const, params: { ...counted.declared } }] : []),
    ...(counted.undeclared.total > 0 ? [{ key: 'front.actions.breakdownUndeclared' as const, params: { ...counted.undeclared } }] : []),
  ];
  return parts.length === 0 ? null : listed(parts, 'dots');
}
