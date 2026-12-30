import { closingBracket, endOfComment, endOfString } from '../../support/text/source-tokens';
import { commentsOf } from './comments-of-source';
export { blankTokens, blankCommentTokens, endOfRegularExpression } from '../../support/text/source-tokens';

/**
 * Preserves lengths and line breaks, otherwise a commented-out declaration would count as live. Only whole-line and
 * block comments: a trailing `//` is left as it is. Strings, templates, regular expressions and those trailing comments
 * are passed over: the slash and star of `'/orders/*'` open no comment, which would hide the steps up to the next close.
 *
 * Reading actions depends on it too: an apostrophe in a comment (« l'effet ») is taken for an opening quote and brace
 * balancing drifts.
 */
export function blankComments(content: string): string {
  const read: string[] = [];
  let from = 0;
  let isCodeOnLine = false;
  const keep = (text: string) => {
    const lineStart = text.lastIndexOf('\n') + 1;
    isCodeOnLine = (lineStart === 0 && isCodeOnLine) || text.slice(lineStart).trim() !== '';
    read.push(text);
  };
  for (const { kind, start, end } of commentsOf(content)) {
    keep(content.slice(from, start));
    const comment = content.slice(start, end);
    keep(kind === 'line' && isCodeOnLine ? comment : blank(comment));
    from = end;
  }
  read.push(content.slice(from));
  return read.join('');
}

const COMMENT_OR_WHAT_HIDES_ONE = /\/\*[\s\S]*?(?:\*\/|$)|\/\/[^\n]*|'(?:\\[\s\S]|[^'\\\n])*'?|"(?:\\[\s\S]|[^"\\\n])*"?|`(?:\\[\s\S]|[^`\\])*`?|\\[\s\S]/g;

/**
 * Trailing comments too, which `blankComments` leaves: strings are read through, so the `//` of a URL stays text,
 * and an escaped slash is passed over, so the `\//` that ends a regular expression opens no comment.
 */
export function blankEveryComment(content: string): string {
  return content.replace(COMMENT_OR_WHAT_HIDES_ONE, (read) => (read.startsWith('/') ? blank(read) : read));
}

/** Comments and the inside of strings: what is left reads as code, lengths and lines kept. */
export function blankCommentsAndStrings(content: string): string {
  return content.replace(COMMENT_OR_WHAT_HIDES_ONE, (read) => {
    if (read.startsWith('\\')) return read;
    return read.startsWith('`') ? blankTextOfTemplate(read) : blank(read);
  });
}

/** What a template interpolates is code like any other. */
function blankTextOfTemplate(template: string): string {
  return template
    .split(/(\$\{(?:[^{}]|\{[^{}]*\})*\})/)
    .map((part, index) => (index % 2 === 1 ? part : blank(part)))
    .join('');
}

function blank(text: string): string {
  return text.replace(/[^\r\n]/g, ' ');
}

/**
 * The string literal a field holds (`description: "Read a customer's account"`), read up to the quote that opened
 * it: a quote of another kind is text, and an escaped one too.
 */
export function literalField(body: string, field: string): string | undefined {
  const literal = new RegExp(String.raw`\b${field}\s*:\s*(['"\x60])((?:\\.|(?!\1)[^\\])+)\1`).exec(body);
  return literal?.[2]?.replace(/\\(.)/g, '$1');
}

export function literalOf(expression: string): string | undefined {
  const literal = /^(['"\x60])((?:\\.|(?!\1)[^\\])+)\1(?:\s+as\s+const)?$/.exec(expression.trim());
  return literal?.[2]?.replace(/\\(.)/g, '$1');
}

/** The text between the parenthesis at `opening` and its match, strings, templates and their holes, comments and regular expressions passed over. */
export function callArguments(text: string, opening: number): string | undefined {
  if (opening < 0) return undefined;
  const closing = closingBracket(text, opening);
  return closing === undefined ? undefined : text.slice(opening + 1, closing);
}

/**
 * Where a call and the calls chained to it end (`Given.Fact(…).applyIn(…)`, `Then(…).not.shown(…)`): past the
 * parenthesis that closes the last of them. A declaration ends there, not at the next one, so that a helper written
 * between two steps belongs to neither.
 */
export function endOfCallChain(text: string, opening: number): number | undefined {
  const closing = closingBracket(text, opening);
  if (closing === undefined) return undefined;
  let end = closing + 1;
  for (;;) {
    const next = chainedCallOpening(text, end);
    const nextClosing = next === undefined ? undefined : closingBracket(text, next);
    if (nextClosing === undefined) return end;
    end = nextClosing + 1;
  }
}

// A property read after the call (`.length`) ends the chain: only names that lead to a parenthesis continue it.
function chainedCallOpening(text: string, from: number): number | undefined {
  let index = afterBlanks(text, from);
  let namesRead = 0;
  for (;;) {
    while (text[index] === '!') index += 1;
    const dot = text.startsWith('?.', index) ? 2 : text[index] === '.' ? 1 : 0;
    if (dot === 0) break;
    const name = /^[\p{L}_$][\p{L}\p{N}_$]*/u.exec(text.slice(index + dot));
    if (name === null) return undefined;
    index = afterBlanks(text, index + dot + name[0].length);
    namesRead += 1;
  }
  const typeArguments = /^<[^()]*>\s*/.exec(text.slice(index))?.[0] ?? '';
  index += typeArguments.length;
  return namesRead > 0 && text[index] === '(' ? index : undefined;
}

function afterBlanks(text: string, from: number): number {
  let index = from;
  for (;;) {
    while (/\s/.test(text[index] ?? '')) index += 1;
    const comment = text[index] === '/' ? endOfComment(text, index) : undefined;
    if (comment === undefined) return index;
    index = comment + 1;
  }
}

// The apostrophe of a comment has no pair on its line: it is read alone.
function quotedTextOrUnpairedQuote(quote: string): string {
  const upToItsPair = String.raw`(?:\\.|[^${quote}\\\n])*${quote}`;
  return `${quote}${upToItsPair}|${quote}(?!${upToItsPair})`;
}

const QUOTED = ["'", '"', '`'].map(quotedTextOrUnpairedQuote).join('|');
// `=>` reads one way only, as an arrow, and a quote with its pair: read in several, a long text would be tried in every way.
const WITHIN_TYPE_ARGUMENTS = String.raw`${QUOTED}|=>|=(?!>)|[^<>='"\x60]`;
const nestedOnce = (inside: string): string => String.raw`(?:${WITHIN_TYPE_ARGUMENTS}|<${inside}>)*`;

/**
 * The type arguments a call may be written with, `Given<MyWorld>(…)` or `UseCases.create<{ sku: string }, Order>(…)`,
 * for the pattern that looks for the call: none, or those it holds up to three levels deep. The `>` of an arrow closes none.
 */
export const TYPE_ARGUMENTS = String.raw`(?:\s*<${nestedOnce(nestedOnce(nestedOnce(`(?:${WITHIN_TYPE_ARGUMENTS})*`)))}>)?`;

/** The 1-based line of an offset in a text. */
export function lineAt(content: string, offset: number): number {
  let line = 1;
  for (let index = 0; index < offset; index += 1) if (content[index] === '\n') line += 1;
  return line;
}

/** The entries of an object literal's body, by key, each with the text of its value; a shorthand is its own value. */
export function objectEntries(body: string): Map<string, string> {
  const entries = new Map<string, string>();
  let depth = 0;
  let start = 0;
  const take = (end: number) => {
    const written = body.slice(start, end);
    const entry = /^\s*(['"]?)([\p{L}\p{N}_$-]+)\1\s*:\s*([\s\S]*?)\s*$/u.exec(written);
    const shorthand = /^\s*([\p{L}_$][\p{L}\p{N}_$]*)\s*$/u.exec(written)?.[1];
    if (entry !== null) entries.set(entry[2] ?? '', entry[3] ?? '');
    else if (shorthand !== undefined) entries.set(shorthand, shorthand);
  };
  for (let index = 0; index < body.length; index += 1) {
    const character = body[index];
    if (character === "'" || character === '"' || character === '`') index = endOfString(body, index);
    else if (character === '{' || character === '(' || character === '[') depth += 1;
    else if (character === '}' || character === ')' || character === ']') depth -= 1;
    else if (character === ',' && depth === 0) {
      take(index);
      start = index + 1;
    }
  }
  take(body.length);
  return entries;
}
