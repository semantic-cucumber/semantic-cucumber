import type { MessageKey } from '../../i18n/catalogs';
import type { Translate } from '../../i18n/translate';

// Enough to know where to start: a large suite misses cases in dozens of use cases, and the report lists them all.
export const NAMED_ACTIONS = 5;

export function actionRows(rows: readonly { readonly action: string; readonly detail: string }[], translate: Translate<MessageKey>): string[] {
  const actions = [...new Set(rows.map((row) => row.action))];
  const named = new Set(actions.slice(0, NAMED_ACTIONS));
  const shown = rows.filter((row) => named.has(row.action));
  const width = Math.max(...shown.map((row) => row.action.length));
  const lines = shown.map((row) => `${row.action.padEnd(width)}   ${row.detail}`);
  if (actions.length > named.size) lines.push(translate('run.summary.moreActions', { count: actions.length - named.size }));
  return lines;
}
