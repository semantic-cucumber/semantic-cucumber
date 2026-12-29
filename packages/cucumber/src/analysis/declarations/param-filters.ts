import { splitTopLevel } from '../sources/constant-values';
import { callArguments } from '../sources/source-text';

/**
 * The params a stub answers for choose its requests and say nothing of its answer: taken out, `op.whenParams(…).verb(`
 * reads as `op.verb(`. Matched by parenthesis, a filter written over several lines or holding a call included.
 */
export function withoutParamFilters(body: string): string {
  const opening = /\.\s*whenParams\s*\(/g;
  let kept = '';
  let from = 0;
  let found: RegExpExecArray | null;
  while ((found = opening.exec(body)) !== null) {
    const closing = closingParenthesis(body, found.index + found[0].length);
    if (closing === undefined) break;
    // The blanks around a filter broken onto its own line go with it, or the verb would no longer follow the operation.
    kept += body.slice(from, found.index).trimEnd();
    from = closing + 1;
    while (/\s/.test(body[from] ?? '')) from++;
    opening.lastIndex = from;
  }
  return kept + body.slice(from);
}

function closingParenthesis(text: string, from: number): number | undefined {
  let depth = 1;
  let quote: string | undefined;
  for (let at = from; at < text.length; at++) {
    const character = text[at]!;
    if (quote !== undefined) {
      if (character === '\\') at++;
      else if (character === quote) quote = undefined;
    } else if (character === "'" || character === '"' || character === '`') quote = character;
    else if (character === '(') depth++;
    else if (character === ')' && --depth === 0) return at;
  }
  return undefined;
}

const NO_BODY: ReadonlySet<string | undefined> = new Set([undefined, 'undefined', 'null', 'void 0']);

/** `succeedsWith(204)` and `succeedsWith(status, undefined)` write a status and no body after it. */
export function writesBodyAfterStatus(afterParenthesis: string): boolean {
  const inside = callArguments(`(${afterParenthesis}`, 0);
  return !NO_BODY.has(inside === undefined ? undefined : splitTopLevel(inside)[1]);
}
