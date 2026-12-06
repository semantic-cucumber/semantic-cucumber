import type { MessageKey, Translate } from '../../../i18n';
import { performedArgumentAt } from './performed-argument';
import type { Command, Range, WizardKind } from '../protocol';

export interface QuickFix {
  readonly title: string;
  readonly kind: 'quickfix';
  readonly isPreferred?: true;
  readonly command: Command<'semanticCucumber.startWizard'>;
}

export interface FixableDiagnostic {
  readonly code?: unknown;
  readonly range: Range;
}

/** TypeScript's « Cannot find name ». */
const UNKNOWN_NAME = 2304;

/**
 * The quick fixes of the diagnostics an editor shows at a place: a definition for a step none reads, its migration for a
 * plain one, and the use case a definition performs when TypeScript knows no such name.
 */
export function quickFixes(uri: string, diagnostics: readonly FixableDiagnostic[], lineText: (line: number) => string, translate: Translate<MessageKey>): QuickFix[] {
  return diagnostics.flatMap((diagnostic): QuickFix[] => {
    if (diagnostic.code === 'undefined') return [wizardFix(translate('editor.action.createDefinition'), 'definition', uri, diagnostic.range)];
    if (diagnostic.code === 'plain') return [wizardFix(translate('editor.action.migrateStep'), 'definition', uri, diagnostic.range)];
    if (codeOf(diagnostic) !== UNKNOWN_NAME) return [];
    const { start, end } = diagnostic.range;
    if (start.line !== end.line) return [];
    const argument = performedArgumentAt(lineText(start.line), end.character);
    if (argument === undefined || argument.start !== start.character) return [];
    return [{ ...wizardFix(translate('editor.action.createUseCase', { name: argument.typed }), 'useCase', uri, diagnostic.range), isPreferred: true }];
  });
}

function wizardFix(title: string, kind: WizardKind, uri: string, range: Range): QuickFix {
  return { title, kind: 'quickfix', command: { title, command: 'semanticCucumber.startWizard', arguments: [{ kind, at: { uri, range } }] } };
}

/** A code comes as a number, or wrapped with the link to its documentation. */
function codeOf(diagnostic: FixableDiagnostic): unknown {
  return typeof diagnostic.code === 'object' && diagnostic.code !== null ? (diagnostic.code as { value?: unknown }).value : diagnostic.code;
}
