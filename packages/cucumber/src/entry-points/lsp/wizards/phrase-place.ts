import path from 'node:path';
import type { StepDeclaration } from '../../../analysis/declarations/step-declarations';
import { definitionValuesAt, valueAsText, valuesWithin, type DefinitionValues, type PhraseValueWritten } from '../../../authoring/source/definition-values';
import type { EditorProject } from '../workspace/editor-project';
import { uriOf } from '../workspace/locations';
import type { Range } from '../protocol';

/** A place of a definition's phrase in a steps file: one of its values, or a piece of it, the values it holds merged. */
export interface PhrasePlace {
  readonly declaration: StepDeclaration;
  readonly definition: DefinitionValues;
  readonly piece: { readonly start: number; readonly end: number };
  /** The value the place is, when it is one. */
  readonly value?: PhraseValueWritten;
  readonly merged: readonly PhraseValueWritten[];
}

/** The place the editor's cursor or selection stands on: a value when it stands within one, a piece otherwise. */
export function phrasePlaceAt(project: EditorProject, uri: string, text: string, range: Range): PhrasePlace | undefined {
  const start = offsetOf(text, range.start);
  const end = offsetOf(text, range.end);
  for (const declaration of project.declarations) {
    if (uriOf(path.join(project.root, declaration.file)) !== uri) continue;
    const definition = definitionValuesAt(text, declaration.line - 1);
    if (definition === undefined) continue;
    const value = definition.values.find((candidate) => candidate.start <= start && end <= candidate.end);
    if (value !== undefined) return { declaration, definition, piece: value, value, merged: [value] };
    const merged = start === end ? undefined : valuesWithin(definition, { start, end });
    if (merged !== undefined) return { declaration, definition, piece: { start, end }, merged };
  }
  return undefined;
}

/** What each step the definition reads writes at the place, in the order of the features. */
export function writtenAt(project: EditorProject, place: PhrasePlace, text: string): string[] {
  const raw = text.slice(place.piece.start, place.piece.end);
  return matchesOf(project, place.declaration).map((values) =>
    unescaped(
      [...place.merged].reverse().reduce((written, value) => {
        const at = value.start - place.piece.start;
        return written.slice(0, at) + (values[place.definition.values.indexOf(value)] ?? '') + written.slice(at + value.end - value.start);
      }, raw),
    ),
  );
}

/** Whether the definition, as this source writes it, still reads every step it reads now. */
export function readsEveryStep(project: EditorProject, declaration: StepDeclaration, source: string): boolean {
  const phrase = phraseOf(source, declaration.line - 1);
  if (phrase === undefined) return false;
  return project.stepsReading(declaration).every(({ step }) => step.played.every((played) => project.reads(played.text, phrase)));
}

/**
 * The source with the value written back as text, when every step writes the same there: as written, else between the
 * quotes a step put around it, whichever still reads them all.
 */
export function textGivenBack(project: EditorProject, place: PhrasePlace, text: string): string | undefined {
  if (place.value === undefined) return undefined;
  const written = new Set(writtenAt(project, place, text));
  if (written.size !== 1) return undefined;
  const [only] = written;
  return [only!, `"${only}"`, `'${only}'`].map((literal) => valueAsText(text, place.definition, place.value!, literal)).find((source) => readsEveryStep(project, place.declaration, source));
}

function matchesOf(project: EditorProject, declaration: StepDeclaration): (readonly string[])[] {
  return project.stepsReading(declaration).flatMap(({ step }) => step.played.flatMap(({ matches }) => matches.filter((match) => match.declaration === declaration).map((match) => match.values)));
}

/** The phrase as the run reads it: the string literal of the steps file, its escapes resolved. */
function phraseOf(source: string, line: number): string | undefined {
  const definition = definitionValuesAt(source, line);
  return definition === undefined ? undefined : source.slice(definition.phrase.start + 1, definition.phrase.end - 1).replace(/\\(.)/g, '$1');
}

/** A piece of a literal as a step reads it: the escapes of the string, then those of the phrase, resolved. */
function unescaped(raw: string): string {
  return raw.replace(/\\(.)/g, '$1').replace(/\\(.)/g, '$1');
}

function offsetOf(text: string, position: Range['start']): number {
  return text.split('\n').slice(0, position.line).reduce((total, line) => total + line.length + 1, 0) + position.character;
}
