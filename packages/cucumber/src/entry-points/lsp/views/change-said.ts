import type { Translator } from '../../../i18n';
import type { EffectChange } from '../runs/run-models';

/** What changed on a measured system, as the editor's Box says it. */
export function describeChange(change: EffectChange, translate: Translator): string {
  switch (change.kind) {
    case 'entries':
      return translate('editor.box.entries', { count: change.count });
    case 'countChange':
      return `${change.delta > 0 ? '+' : '−'}${translate('editor.box.entries', { count: Math.abs(change.delta) })}`;
    case 'contentChanged':
      return translate('editor.box.contentChanged');
    case 'keptNow':
      return change.count === undefined ? translate('editor.box.keptNow') : translate('editor.box.keptNowEntries', { count: change.count });
    case 'noLongerKept':
      return translate('editor.box.noLongerKept');
    case 'state': {
      const parts = [
        ...(change.created > 0 ? [translate('editor.box.created', { count: change.created })] : []),
        ...(change.updated > 0 ? [translate('editor.box.updated', { count: change.updated })] : []),
        ...(change.removed > 0 ? [translate('editor.box.removed', { count: change.removed })] : []),
      ];
      return parts.length === 0 ? translate('editor.box.unchanged') : parts.join(' · ');
    }
    default:
      return translate('editor.box.changed');
  }
}
