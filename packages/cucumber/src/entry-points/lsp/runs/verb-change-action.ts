import type { MessageKey, Translate } from '../../../i18n';
import { withCheckVerb } from '../../../authoring/source/written-checks';
import { changesEdit } from '../workspace/workspace-edits';
import type { VerbChange } from './run-findings';
import type { FixableDiagnostic } from '../language-features/code-actions';
import type { EditAction } from '../language-features/value-actions';

/**
 * The quick fix of a write the last run saw and a Then only reads as it stands: the verb of its check changed in its
 * definition. Offered only where the finding carries the change, and where the definition of that phrase still reads
 * the place that way in the file as it is now, wherever it stands since the run.
 */
export function verbChangeActions(diagnostics: readonly (FixableDiagnostic & { readonly data?: unknown })[], textOf: (uri: string) => string | undefined, translate: Translate<MessageKey>): EditAction[] {
  return diagnostics.flatMap((diagnostic): EditAction[] => {
    const change = diagnostic.code === 'writeReadAsState' ? (diagnostic.data as VerbChange | undefined) : undefined;
    const before = change === undefined ? undefined : textOf(change.uri);
    const after = change === undefined || before === undefined ? undefined : withCheckVerb(before, change.check, change.verb);
    if (change === undefined || before === undefined || after === undefined) return [];
    return [{ title: translate('editor.action.checkAsChange', { verb: change.verb }), kind: 'quickfix', edit: changesEdit([{ uri: change.uri, before, after }]) }];
  });
}
