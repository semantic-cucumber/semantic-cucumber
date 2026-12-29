import { splitTopLevel } from '../sources/constant-values';
import { callArguments } from '../sources/source-text';
import { WAITING_COMBINATORS } from '../../vocabulary/steps/absence-reading';

export interface SourcePosition {
  /** 0-based. */
  readonly line: number;
  readonly character: number;
}

/** A place a definition leaves empty, to write later: an API's answer, a row, the body of a facet or a check, the use case a Result reads or the check of its result. */
export interface LeftToWrite {
  readonly kind: 'answer' | 'row' | 'body' | 'useCase' | 'result';
  /** What it is for: `customers.readProfile`, `customersDb.tables.address`, `Then.Result` while no use case is named. */
  readonly target: string;
  /** The empty braces or brackets, the closing one included. */
  readonly start: SourcePosition;
  readonly end: SourcePosition;
}

const IDENTIFIER_CHAIN = String.raw`[\p{L}\p{N}_$]+(?:\.[\p{L}\p{N}_$]+)*`;
const TARGET = new RegExp(String.raw`^${IDENTIFIER_CHAIN}$`, 'u');
const USE_CASES = new RegExp(String.raw`^(?:${IDENTIFIER_CHAIN}|\[[^[\]]*\])$`, 'u');
const NO_USE_CASE = /^\[\s*\]$/;
// A check's budget stands between its target and its callbacks: `.shown(Layout.toasts, within('5s'), (shown) => {})`.
const BUDGET = new RegExp(String.raw`^(?:${WAITING_COMBINATORS}|immediately)\(`);
const EMPTY_BODY = /^(?:async\s+)?(?:\([^)]*\)|[\p{L}_$][\p{L}\p{N}_$]*)\s*=>\s*(\{\s*\})$/u;
const EMPTY_ANSWER = /\.succeedsWith\(\s*[\p{L}\p{N}_$.]+\s*,\s*(\{\s*\})\s*,?\s*\)/gu;
const EMPTY_ROW = new RegExp(String.raw`(${IDENTIFIER_CHAIN})\.insert\(\s*(\{\s*\})\s*\)`, 'gu');
const RESULT = 'Then.Result';
/** What a Result chains, to give with the chains read when the definition is one. */
export const RESULT_CHAIN = 'of';
/** The form of a refusal whose callback reads what an element shows, after its target like a check. */
export const NOTIFICATION_CHAIN = 'notifiedBy';

/** An argument as written, and where it starts in the file. */
interface WrittenArgument {
  readonly text: string;
  readonly offset: number;
}

/**
 * The places left empty in the facets and checks chained to a definition, `.applyIn(system, callback)` and the like,
 * and in the `.of(useCases, callback)` of a Result, between two offsets of its file. An empty `{}` or `[]` is what a
 * generated definition writes until its author fills it.
 */
export function leftToWriteIn(content: string, from: number, to: number, chains: readonly string[]): LeftToWrite[] {
  const found: LeftToWrite[] = [];
  const chained = new RegExp(String.raw`\.(${chains.join('|')})\s*\(`, 'gu');
  chained.lastIndex = from;
  let call: RegExpExecArray | null;
  while ((call = chained.exec(content)) !== null && call.index < to) {
    const opening = call.index + call[0].length - 1;
    const written = writtenArguments(content, opening);
    if (written === undefined) continue;
    found.push(...(call[1] === RESULT_CHAIN ? placesInResult(content, written) : placesInChain(content, written)));
  }
  return found.sort((left, right) => left.start.line - right.start.line || left.start.character - right.start.character);
}

function writtenArguments(content: string, opening: number): WrittenArgument[] | undefined {
  const inside = callArguments(content, opening);
  if (inside === undefined) return undefined;
  let searchedFrom = 0;
  return splitTopLevel(inside).map((text) => {
    const at = inside.indexOf(text, searchedFrom);
    searchedFrom = at + text.length;
    return { text, offset: opening + 1 + at };
  });
}

/** A facet or a check: its target first, then its callbacks, a reading before what verifies it. The first one left empty is the one to write. */
function placesInChain(content: string, written: readonly WrittenArgument[]): LeftToWrite[] {
  const [target, ...rest] = written;
  if (target === undefined || !TARGET.test(target.text)) return [];
  const callbacks = rest.filter((argument) => !BUDGET.test(argument.text));
  const body = callbacks.map((callback) => emptyBodyIn(content, callback, target.text)).find((place) => place !== undefined);
  if (body !== undefined) return [body];
  return callbacks.flatMap((callback) => [
    ...[...callback.text.matchAll(EMPTY_ANSWER)].map((answer) => placeAt(content, 'answer', target.text, callback.offset + answer.index + answer[0].indexOf('{'), answer[1]!)),
    ...[...callback.text.matchAll(EMPTY_ROW)].map((row) => placeAt(content, 'row', row[1]!, callback.offset + row.index + row[0].lastIndexOf(row[2]!), row[2]!)),
  ]);
}

/** The `.of` of a Result: the use cases it reads, an empty list while none is named, then its check, which waits for the use case to be named. */
function placesInResult(content: string, written: readonly WrittenArgument[]): LeftToWrite[] {
  const [useCases, check] = written;
  if (useCases === undefined || written.length !== 2 || !USE_CASES.test(useCases.text)) return [];
  if (NO_USE_CASE.test(useCases.text)) return [placeAt(content, 'useCase', RESULT, useCases.offset, useCases.text)];
  const named = useCases.text.replace(/^\[|\]$/g, '').split(',').map((useCase) => useCase.trim()).filter((useCase) => useCase !== '').join(', ');
  const body = emptyBodyIn(content, check, named);
  return body === undefined ? [] : [{ ...body, kind: 'result' }];
}

function emptyBodyIn(content: string, callback: WrittenArgument | undefined, target: string): LeftToWrite | undefined {
  const body = callback === undefined ? null : EMPTY_BODY.exec(callback.text);
  if (callback === undefined || body === null) return undefined;
  return placeAt(content, 'body', target, callback.offset + body[0].lastIndexOf(body[1]!), body[1]!);
}

function placeAt(content: string, kind: LeftToWrite['kind'], target: string, offset: number, written: string): LeftToWrite {
  return { kind, target, start: positionAt(content, offset), end: positionAt(content, offset + written.length) };
}

function positionAt(content: string, offset: number): SourcePosition {
  const before = content.slice(0, offset);
  const lineStart = before.lastIndexOf('\n') + 1;
  return { line: before.split('\n').length - 1, character: offset - lineStart };
}
