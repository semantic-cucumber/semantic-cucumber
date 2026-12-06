import type { CatalogText } from '../../../../support/view-text';

/**
 * A scenario whose gestures the run did not record feeds no page: every screen built on the pages crossed says how
 * many are missing, or its figures read as those of the whole suite.
 */
export function unmeasuredReserveOf(coverage: { readonly unmeasuredScenarios?: number } | null | undefined): CatalogText | null {
  const count = coverage?.unmeasuredScenarios ?? 0;
  return count > 0 ? { key: 'front.actions.unmeasured', params: { count } } : null;
}
