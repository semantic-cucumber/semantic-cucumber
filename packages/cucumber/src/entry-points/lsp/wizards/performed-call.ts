import { splitTopLevel } from '../../../analysis/sources/constant-values';
import { blankEveryComment, callArguments } from '../../../analysis/sources/source-text';
import type { Position, Range } from '../protocol';

/**
 * `performs(name` becomes `performs(name, {})` when the use case needs keys: none is written for the author, the
 * compiler names each one missing. What the call already passes is kept as written, and a use case that needs nothing
 * is named alone.
 */
export function performedCall(text: string, range: Range, name: string, keys: readonly string[]): string {
  const start = offsetOf(text, range.start);
  const end = offsetOf(text, range.end);
  const performed = keys.length === 0 || passesSomething(text, start) ? name : `${name}, {}`;
  return text.slice(0, start) + performed + text.slice(end);
}

/** Whether a value follows the name in the call, a comment never counting for one. */
function passesSomething(text: string, nameStart: number): boolean {
  const opening = text.slice(0, nameStart).trimEnd().length - 1;
  const written = text[opening] === '(' ? callArguments(text, opening) : undefined;
  return written !== undefined && splitTopLevel(blankEveryComment(written)).length > 1;
}

function offsetOf(text: string, position: Position): number {
  const lines = text.split('\n');
  return lines.slice(0, position.line).reduce((offset, line) => offset + line.length + 1, 0) + position.character;
}
