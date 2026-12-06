import type { MessageKey, Translate } from '../../../i18n';
import { stubsAnExternalApi, type TouchedReference } from './touched-systems';
import { translateOr } from '../views/view-texts';
import { writtenNameOf, type SemanticOperation } from '../../../vocabulary/steps/convention';

const KEYWORD: Readonly<Record<string, string>> = { context: 'Given', action: 'When', outcome: 'Then' };

/** What a semantic step does, `State set up`: a Given that stubs an external API poses a dependency. */
export function purposeOf(role: string, operation: SemanticOperation, references: readonly TouchedReference[], translate: Translate<MessageKey>): string {
  if (role === 'context' && operation === 'State' && stubsAnExternalApi(references)) return translate('editor.purpose.stub');
  const written = writtenNameOf(operation);
  return translateOr(translate, `editor.purpose.${KEYWORD[role] ?? ''}.${written}`, written);
}
