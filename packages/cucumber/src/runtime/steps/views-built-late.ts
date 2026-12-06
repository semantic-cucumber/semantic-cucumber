import type { MessageKey, Translate } from '../../i18n';

/** The end-of-run notice on views built once the run had started: nobody reset them nor subscribed them. */
export function formatViewsBuiltLate(views: readonly object[], translate: Translate<MessageKey>): string {
  if (views.length === 0) return '';
  const names = views.map((view) => (view as { name?: unknown }).name).filter((name): name is string => typeof name === 'string');
  return `\n${translate('effects.viewsBuiltLate', { count: names.length, views: names.join(', ') })}`;
}
