import { blankEveryComment, callArguments, endOfCallChain, endOfRegularExpression, TYPE_ARGUMENTS } from '../../analysis/sources/source-text';

export type DefinitionKeyword = 'Given' | 'When' | 'Then';

export interface PlacedDefinition {
  readonly keyword: DefinitionKeyword;
  /** Where its leading comment starts, so that a comment stays with the definition it describes. */
  readonly start: number;
  readonly end: number;
}

const TOP_LEVEL_DEFINITION = new RegExp(String.raw`^(Given|When|Then)\b[\w.]*${TYPE_ARGUMENTS}\s*\(`, 'gm');
const DEFINITION_AT_LINE_START = new RegExp(String.raw`^[ \t]*(?:Given|When|Then)\b[\w.]*${TYPE_ARGUMENTS}\s*\(`);

/** The definitions written at the top level of a file, each from its leading comment to its last chained call. */
export function topLevelDefinitions(source: string): PlacedDefinition[] {
  const code = blankEveryComment(source);
  return [...code.matchAll(TOP_LEVEL_DEFINITION)].flatMap((match) => {
    const end = endOfStatement(code, match.index + match[0].length - 1);
    if (end === undefined) return [];
    return [{ keyword: match[1] as DefinitionKeyword, start: leadingCommentStart(source, match.index), end: pastCommentsEndingTheLine(source, end) }];
  });
}

const COMMENTS_CLOSED_ON_THE_LINE = /^(?:[ \t]*\/\*.*?\*\/)*(?:[ \t]*\/\/.*)?/;

function pastCommentsEndingTheLine(source: string, end: number): number {
  const comments = COMMENTS_CLOSED_ON_THE_LINE.exec(source.slice(end))?.[0] ?? '';
  const endsTheLine = /^[ \t]*\r?(?:\n|$)/.test(source.slice(end + comments.length));
  return endsTheLine ? end + comments.trimEnd().length : end;
}

/** A definition written at a line: its whole statement, the blank line after it included, and its callback as written. */
export function definitionStatementAt(source: string, line: number): { readonly start: number; readonly end: number; readonly body: string } | undefined {
  const start = source.split('\n').slice(0, line).reduce((offset, written) => offset + written.length + 1, 0);
  const code = blankEveryComment(source);
  const opening = DEFINITION_AT_LINE_START.exec(code.slice(start));
  if (opening === null) return undefined;
  const parenthesis = start + opening[0].length - 1;
  const end = endOfStatement(code, parenthesis);
  const written = callArguments(code, parenthesis);
  if (end === undefined || written === undefined) return undefined;
  const trailing = /^[ \t]*\r?\n(?:[ \t]*\r?\n)?/.exec(source.slice(end))?.[0] ?? '';
  const body = lastArgument(written);
  return { start, end: end + trailing.length, body: source.slice(parenthesis + 1 + body.start, parenthesis + 1 + body.end) };
}

/** Where the last argument of a call is written among its arguments, its nested calls and strings kept whole. */
function lastArgument(written: string): { readonly start: number; readonly end: number } {
  let depth = 0;
  let last = 0;
  for (let index = 0; index < written.length; index += 1) {
    const character = written[index]!;
    if (character === '\\') index += 1;
    else if (character === "'" || character === '"' || character === '`') index = endOfQuoted(written, index);
    else if (character === '/') index = endOfRegularExpression(written, index) ?? index;
    else if ('([{'.includes(character)) depth += 1;
    else if (')]}'.includes(character)) depth -= 1;
    else if (character === ',' && depth === 0 && written.slice(index + 1).trim() !== '') last = index + 1;
  }
  const argument = written.slice(last);
  const start = last + argument.length - argument.trimStart().length;
  return { start, end: Math.max(start, last + argument.trimEnd().replace(/,$/, '').trimEnd().length) };
}

function endOfQuoted(text: string, opening: number): number {
  for (let index = opening + 1; index < text.length; index += 1) {
    if (text[index] === '\\') index += 1;
    else if (text[index] === text[opening]) return index;
  }
  return text.length;
}

/** Past the closing parenthesis of a call and of each call chained to it, its semicolon included. */
function endOfStatement(source: string, opening: number): number | undefined {
  const end = endOfCallChain(source, opening);
  if (end === undefined) return undefined;
  return source[end] === ';' ? end + 1 : end;
}

/** The comment lines right above a definition stay with it. */
function leadingCommentStart(source: string, start: number): number {
  let begin = start;
  for (;;) {
    const before = source.slice(0, begin).replace(/\n$/, '');
    const lastLine = before.slice(before.lastIndexOf('\n') + 1);
    if (!/^\s*(?:\/\/|\/\*|\*)/.test(lastLine) || before === '') return begin;
    begin = before.lastIndexOf('\n') + 1;
  }
}
