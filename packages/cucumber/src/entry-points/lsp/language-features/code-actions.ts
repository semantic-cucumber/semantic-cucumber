import type { MessageKey, Translate } from '../../../i18n';
import { performedArgumentAt } from './performed-argument';
import { withImportMoved } from '../../../authoring/source/source-edits';
import { importsOf } from '../../../authoring/source/written-imports';
import { ACTORS_NAMES, isActorsModule, SEMANTIC_CUCUMBER_FRONT_MODULE, SEMANTIC_CUCUMBER_MODULE } from '../../../support/module-specifier';
import type { Command, Range, WizardKind } from '../protocol';
import { positionAt } from '../workspace/locations';
import { changesEdit } from '../workspace/workspace-edits';
import type { EditAction } from './value-actions';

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

/** What each line underlined imports of the actors moved to the other entry, its other names staying where they are. */
export function misplacedActorsImportActions(diagnostics: readonly FixableDiagnostic[], uri: string, text: string | undefined, translate: Translate<MessageKey>): EditAction[] {
  if (text === undefined) return [];
  return diagnostics.flatMap(({ code, range }): EditAction[] => {
    const misplaced = code === 'misplacedActorsImport' ? actorsImportedAt(text, range.start.line) : undefined;
    if (misplaced === undefined) return [];
    const { from, names } = misplaced;
    const to = from === SEMANTIC_CUCUMBER_MODULE ? SEMANTIC_CUCUMBER_FRONT_MODULE : SEMANTIC_CUCUMBER_MODULE;
    const after = names.reduce((source, { localName }) => withImportMoved(source, localName, { from, to }), text);
    const title = translate('editor.action.importActorsFrom', { names: names.map(({ importedName }) => importedName).join(', '), module: to });
    return [{ title, kind: 'quickfix', edit: changesEdit([{ uri, before: text, after }]) }];
  });
}

function actorsImportedAt(text: string, line: number) {
  const written = importsOf(text).imports.find(({ start }) => positionAt(text, start).line === line);
  const names = written?.named?.names.filter(({ importedName }) => ACTORS_NAMES.includes(importedName)) ?? [];
  return written === undefined || names.length === 0 || !isActorsModule(written.specifier) ? undefined : { from: written.specifier, names };
}

function wizardFix(title: string, kind: WizardKind, uri: string, range: Range): QuickFix {
  return { title, kind: 'quickfix', command: { title, command: 'semanticCucumber.startWizard', arguments: [{ kind, at: { uri, range } }] } };
}

/** A code comes as a number, or wrapped with the link to its documentation. */
function codeOf(diagnostic: FixableDiagnostic): unknown {
  return typeof diagnostic.code === 'object' && diagnostic.code !== null ? (diagnostic.code as { value?: unknown }).value : diagnostic.code;
}
