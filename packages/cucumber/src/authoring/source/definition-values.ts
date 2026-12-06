import { blankEveryComment } from '../../analysis/sources/source-text';
import { definitionStatementAt } from './definition-statements';

/** A value of a definition's phrase, `{value:string}`, where the steps file writes it. */
export interface PhraseValueWritten {
  readonly name: string;
  /** The type after the colon; a slot written `{duration}` is of the type it is named after. */
  readonly type: string;
  readonly start: number;
  readonly end: number;
}

/** A definition of a steps file: its whole statement, its phrase literal, and the values the phrase names. */
export interface DefinitionValues {
  readonly start: number;
  readonly end: number;
  readonly phrase: { readonly start: number; readonly end: number };
  readonly values: readonly PhraseValueWritten[];
}

const NEUTRAL_NAME = /^value\d*$/;
const IDENTIFIER_CHARACTER = /[\p{L}\p{N}_$]/u;

/** The definition whose statement starts at this 0-based line, its phrase written as a string. */
export function definitionValuesAt(source: string, line: number): DefinitionValues | undefined {
  const statement = definitionStatementAt(source, line);
  if (statement === undefined) return undefined;
  const opening = source.indexOf('(', statement.start);
  const quote = /^\s*(['"`])/.exec(source.slice(opening + 1));
  if (quote === null) return undefined;
  const phraseStart = opening + 1 + quote[0].length - 1;
  const phraseEnd = endOfLiteral(source, phraseStart);
  return { start: statement.start, end: statement.end, phrase: { start: phraseStart, end: phraseEnd }, values: valuesIn(source, phraseStart + 1, phraseEnd - 1) };
}

/** The name an assistant gives a value it cannot know the meaning of. */
export function isNeutralName(name: string): boolean {
  return NEUTRAL_NAME.test(name);
}

/** The slot as a phrase writes it: `{duration}` when the name is the type's, `{label:string}` otherwise. */
export function writtenSlot(name: string, type: string): string {
  return name === type ? `{${name}}` : `{${name}:${type}}`;
}

/**
 * The source with one value of a definition renamed or retyped: the slot in the phrase, and, under a new name, each
 * place its definition reads it. Text in quotes is left alone, so a label saying "value" stays as written.
 */
export function renamedValue(source: string, definition: DefinitionValues, value: PhraseValueWritten, chosen: { readonly name: string; readonly type: string }): string {
  const withSlot = source.slice(0, value.start) + writtenSlot(chosen.name, chosen.type) + source.slice(value.end);
  if (chosen.name === value.name) return withSlot;
  const shift = withSlot.length - source.length;
  const codeStart = definition.phrase.end + shift;
  const codeEnd = definition.end + shift;
  return withSlot.slice(0, codeStart) + renamedIdentifier(withSlot.slice(codeStart, codeEnd), value.name, chosen.name) + withSlot.slice(codeEnd);
}

/** The values a piece of the phrase holds whole; none when the piece cuts one, or goes past the phrase. */
export function valuesWithin(definition: DefinitionValues, piece: { readonly start: number; readonly end: number }): PhraseValueWritten[] | undefined {
  if (piece.start >= piece.end || piece.start <= definition.phrase.start || piece.end >= definition.phrase.end) return undefined;
  const cut = definition.values.some((value) => value.start < piece.end && piece.start < value.end && (value.start < piece.start || value.end > piece.end));
  return cut ? undefined : definition.values.filter((value) => piece.start <= value.start && value.end <= piece.end);
}

/**
 * The source with a piece of the phrase made a value: the values it held merge into it, and each callback that reads
 * values reads the new one instead. A use of a merged value left in the code is the compiler's to point at.
 */
export function addedValue(source: string, definition: DefinitionValues, piece: { readonly start: number; readonly end: number }, chosen: { readonly name: string; readonly type: string }): string {
  const merged = new Set((valuesWithin(definition, piece) ?? []).map((value) => value.name));
  const withSlot = source.slice(0, piece.start) + writtenSlot(chosen.name, chosen.type) + source.slice(piece.end);
  return withDestructurings(withSlot, definition, withSlot.length - source.length, (names) => [...names.filter((name) => !merged.has(name)), chosen.name]);
}

/** The source with a value written back as the text every step writes there, escaped as a phrase reads it. */
export function valueAsText(source: string, definition: DefinitionValues, value: PhraseValueWritten, literal: string): string {
  const quote = source[definition.phrase.start]!;
  const written = literal.replace(/[(){}/\\]/g, '\\$&').replace(/\\/g, '\\\\').replaceAll(quote, `\\${quote}`);
  const withText = source.slice(0, value.start) + written + source.slice(value.end);
  return withDestructurings(withText, definition, withText.length - source.length, (names) => names.filter((name) => name !== value.name));
}

/** Each callback of the statement whose parameters destructure the values of the phrase, given the names it now reads. */
function withDestructurings(source: string, definition: DefinitionValues, shift: number, names: (read: readonly string[]) => string[]): string {
  const codeStart = definition.phrase.end + shift;
  const codeEnd = definition.end + shift;
  const code = source.slice(codeStart, codeEnd).replace(/\(([^()]*)\)(\s*=>)/g, (written, parameters: string, arrow: string) => {
    const destructured = /,?\s*\{([^{}]*)\}\s*$/.exec(parameters);
    if (destructured === null) return written;
    const read = destructured[1]!.split(',').map((name) => name.trim()).filter((name) => name !== '');
    const kept = names(read);
    const before = parameters.slice(0, destructured.index);
    const separator = destructured[0].startsWith(',') ? ', ' : '';
    return `(${kept.length === 0 ? before : `${before}${separator}{ ${kept.join(', ')} }`})${arrow}`;
  });
  return source.slice(0, codeStart) + code + source.slice(codeEnd);
}

function valuesIn(source: string, start: number, end: number): PhraseValueWritten[] {
  const values: PhraseValueWritten[] = [];
  for (let index = start; index < end; index += 1) {
    if (source[index] !== '{' || source.slice(index - 2, index) === '\\\\') continue;
    const closing = source.indexOf('}', index);
    if (closing === -1 || closing >= end) break;
    const [name = '', type] = source.slice(index + 1, closing).split(':').map((part) => part.trim());
    values.push({ name, type: type ?? name, start: index, end: closing + 1 });
    index = closing;
  }
  return values;
}

function endOfLiteral(source: string, opening: number): number {
  const quote = source[opening];
  for (let index = opening + 1; index < source.length; index += 1) {
    if (source[index] === '\\') index += 1;
    else if (source[index] === quote) return index + 1;
  }
  return source.length;
}

function renamedIdentifier(code: string, from: string, to: string): string {
  const outsideComments = blankEveryComment(code);
  let renamed = '';
  for (let index = 0; index < code.length; index += 1) {
    const character = code[index]!;
    if (outsideComments[index] !== character) renamed += character;
    else if (character === "'" || character === '"') {
      const end = endOfLiteral(code, index);
      renamed += code.slice(index, end);
      index = end - 1;
    } else if (code.startsWith(from, index) && readsIdentifier(code, index, from)) {
      renamed += to;
      index += from.length - 1;
    } else renamed += character;
  }
  return renamed;
}

/** The whole identifier, not a property read through a dot nor the key of an object written in the code. */
function readsIdentifier(code: string, index: number, name: string): boolean {
  const before = code[index - 1] ?? '';
  const after = code[index + name.length] ?? '';
  if (IDENTIFIER_CHARACTER.test(before) || before === '.' || IDENTIFIER_CHARACTER.test(after)) return false;
  const isKey = /^\s*:(?!:)/.test(code.slice(index + name.length)) && /[{,]\s*$/.test(code.slice(0, index));
  return !isKey;
}
