import type { MessageKey, Translate } from '../../../i18n';
import { lineRange } from '../workspace/locations';
import type { Command, Range } from '../protocol';

/** The use case name being written inside `.performs(`, and its place on the line. */
export interface PerformedArgument {
  readonly start: number;
  readonly end: number;
  readonly typed: string;
}

export function performedArgumentAt(lineText: string, column: number): PerformedArgument | undefined {
  const match = /\.performs\(\s*([\p{L}_$][\p{L}\p{N}_$]*)?$/u.exec(lineText.slice(0, column));
  if (match === null) return undefined;
  const typed = match[1] ?? '';
  const after = /^[\p{L}\p{N}_$]*/u.exec(lineText.slice(column))?.[0] ?? '';
  return { start: column - typed.length, end: column + after.length, typed: typed + after };
}

export interface NewUseCaseCompletion {
  readonly label: string;
  readonly kind: 4;
  readonly filterText: string;
  readonly sortText: string;
  readonly preselect: true;
  readonly textEdit: { readonly range: Range; readonly newText: string };
  readonly command: Command<'semanticCucumber.startWizard'>;
}

/** Inside `.performs(`, a new use case is one choice among the existing names the language's own server offers. */
export function newUseCaseCompletion(uri: string, line: number, lineText: string, character: number, translate: Translate<MessageKey>): NewUseCaseCompletion[] {
  const argument = performedArgumentAt(lineText, character);
  if (argument === undefined) return [];
  const range = lineRange(line, argument.start, argument.end);
  const title = translate('editor.completion.newUseCase');
  return [
    {
      label: title,
      kind: 4,
      // Kept visible whatever is typed: the name typed so far becomes the new use case's.
      filterText: argument.typed,
      sortText: '\u0000',
      preselect: true,
      textEdit: { range, newText: argument.typed },
      command: { title, command: 'semanticCucumber.startWizard', arguments: [{ kind: 'useCase', at: { uri, range } }] },
    },
  ];
}
