import path from 'node:path';
import type { MessageKey, Translate } from '../../../i18n';
import { definitionValuesAt, isNeutralName, renamedValue } from '../../../authoring/source/definition-values';
import type { EditorProject } from '../workspace/editor-project';
import { positionAt, uriOf } from '../workspace/locations';
import { phrasePlaceAt, textGivenBack } from '../wizards/phrase-place';
import { nameCheck } from '../wizards/value-wizard';
import { changesEdit } from '../workspace/workspace-edits';
import { DIAGNOSTIC_SOURCES, type Range } from '../protocol';
import type { QuickFix } from './code-actions';

/** A steps file as the editor holds it. */
export interface SourceAt {
  readonly project: EditorProject;
  readonly text: string;
}

export interface ValueDiagnostic {
  readonly range: Range;
  readonly severity: 3;
  readonly source: string;
  readonly code: 'neutralValue';
  readonly message: string;
}

/** An action that writes its change at once, with no question to ask. */
export interface EditAction {
  readonly title: string;
  readonly kind: 'quickfix';
  readonly edit: ReturnType<typeof changesEdit>;
}

/**
 * On a value of a definition's phrase, naming and typing it, and giving it back to the text when every step writes the
 * same there; on a piece of the phrase, making it a value.
 */
export function valueActions(source: SourceAt | undefined, uri: string, range: Range, translate: Translate<MessageKey>): (QuickFix | EditAction)[] {
  const place = source === undefined ? undefined : phrasePlaceAt(source.project, uri, source.text, range);
  if (source === undefined || place === undefined) return [];
  if (place.value === undefined) return [wizardAction(translate('editor.action.makeValue'), uri, range)];
  const back = textGivenBack(source.project, place, source.text);
  const title = translate('editor.action.valueAsText');
  return [wizardAction(translate('editor.action.nameValue'), uri, range), ...(back === undefined ? [] : [{ title, kind: 'quickfix' as const, edit: changesEdit([{ uri, before: source.text, after: back }]) }])];
}

export class ValueRenameRefused extends Error {}

/** The name of the value the cursor stands in, as the phrase writes it: elsewhere, renaming is another server's. */
export function preparedValueRename(source: SourceAt | undefined, uri: string, position: Range['start']): { range: Range; placeholder: string } | null {
  const value = source === undefined ? undefined : phrasePlaceAt(source.project, uri, source.text, { start: position, end: position })?.value;
  if (source === undefined || value === undefined) return null;
  return { range: rangeOf(source.text, value.start + 1, value.start + 1 + value.name.length), placeholder: value.name };
}

/** The value renamed in its phrase and in the code of its definition, its type kept. */
export function valueRenamed(source: SourceAt | undefined, uri: string, position: Range['start'], newName: string, translate: Translate<MessageKey>): ReturnType<typeof changesEdit> | null {
  const place = source === undefined ? undefined : phrasePlaceAt(source.project, uri, source.text, { start: position, end: position });
  if (source === undefined || place?.value === undefined) return null;
  const others = new Set(place.definition.values.filter((other) => other !== place.value).map((other) => other.name));
  const checked = nameCheck(newName.trim(), others, translate);
  if (!checked.ok) throw new ValueRenameRefused(checked.message);
  return changesEdit([{ uri, before: source.text, after: renamedValue(source.text, place.definition, place.value, { name: newName.trim(), type: place.value.type }) }]);
}

function wizardAction(title: string, uri: string, range: Range): QuickFix {
  return { title, kind: 'quickfix', command: { title, command: 'semanticCucumber.startWizard', arguments: [{ kind: 'value', at: { uri, range } }] } };
}

/** A value an assistant named without knowing what it means: information, which the action above settles. */
export function neutralValueDiagnostics(source: SourceAt | undefined, uri: string, translate: Translate<MessageKey>): ValueDiagnostic[] {
  if (source === undefined) return [];
  const { project, text } = source;
  return project.declarations
    .filter((declaration) => uriOf(path.join(project.root, declaration.file)) === uri)
    .flatMap((declaration) => definitionValuesAt(text, declaration.line - 1)?.values ?? [])
    .filter((value) => isNeutralName(value.name))
    .map((value) => ({ range: rangeOf(text, value.start, value.end), severity: 3, source: DIAGNOSTIC_SOURCES.steps, code: 'neutralValue', message: translate('editor.diagnostic.neutralValue') }));
}

function rangeOf(text: string, start: number, end: number): Range {
  return { start: positionAt(text, start), end: positionAt(text, end) };
}
