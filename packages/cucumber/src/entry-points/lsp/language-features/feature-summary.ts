import type { MessageKey, Translate } from '../../../i18n';
import type { ResolvedStep } from '../workspace/editor-project';

/** How much of a feature is semantic, among its defined steps. */
export function featureSummary(steps: readonly ResolvedStep[], translate: Translate<MessageKey>): { readonly text: string; readonly tooltip: string } | null {
  const defined = steps.filter((step) => step.status !== 'undefined').length;
  if (defined === 0) return null;
  const semantic = steps.filter((step) => step.status === 'semantic').length;
  return {
    text: translate('editor.summary.text', { semantic, defined }),
    tooltip: translate('editor.summary.tooltip', { semantic, defined, others: defined - semantic }),
  };
}
