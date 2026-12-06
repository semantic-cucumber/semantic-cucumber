/**
 * Preserves lengths and line breaks, otherwise a commented-out declaration would count as live. Only whole-line and
 * block comments: a trailing `//` is left alone because an unescaped slash may belong to a regular expression.
 *
 * Reading actions depends on it too: an apostrophe in a comment (« l'effet ») is taken for an opening quote and brace
 * balancing drifts.
 */
export function blankComments(content: string): string {
  const blank = (match: string) => match.replace(/[^\n]/g, ' ');

  return content.replace(/\/\*[\s\S]*?\*\//g, blank).replace(/^[ \t]*\/\/.*$/gm, blank);
}

const COMMENT_OR_WHAT_HIDES_ONE = /\/\*[\s\S]*?(?:\*\/|$)|\/\/[^\n]*|'(?:\\[\s\S]|[^'\\\n])*'?|"(?:\\[\s\S]|[^"\\\n])*"?|`(?:\\[\s\S]|[^`\\])*`?|\\[\s\S]/g;

/**
 * Trailing comments too, which `blankComments` leaves: strings are read through, so the `//` of a URL stays text,
 * and an escaped slash is passed over, so the `\//` that ends a regular expression opens no comment.
 */
export function blankEveryComment(content: string): string {
  return content.replace(COMMENT_OR_WHAT_HIDES_ONE, (read) => (read.startsWith('/') ? read.replace(/[^\r\n]/g, ' ') : read));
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

const CLOSING_OF: Readonly<Record<string, string>> = { '(': ')', '{': '}' };

// Only the bracket opened is counted: the others sit in what a token passes over, or pair up within it.
function closingBracket(text: string, opening: number): number | undefined {
  const open = text[opening] ?? '';
  const close = CLOSING_OF[open];
  if (close === undefined) return undefined;
  let depth = 0;
  for (let index = opening; index < text.length; index += 1) {
    const char = text[index];
    const passed = endOfTokenAt(text, index);
    if (passed !== undefined) index = passed;
    else if (char === open) depth += 1;
    else if (char === close) {
      depth -= 1;
      if (depth === 0) return index;
    }
  }
  return undefined;
}

function endOfTokenAt(text: string, index: number): number | undefined {
  const char = text[index];
  if (char === "'" || char === '"') return endOfString(text, index);
  if (char === '`') return endOfTemplate(text, index);
  if (char === '/') return endOfComment(text, index) ?? endOfRegularExpression(text, index);
  return undefined;
}

// A hole may hold a template of its own: `a ${f(`b)`)} c`.
function endOfTemplate(text: string, opening: number): number {
  for (let index = opening + 1; index < text.length; index += 1) {
    const char = text[index];
    if (char === '\\') index += 1;
    else if (char === '`') return index;
    else if (char === '$' && text[index + 1] === '{') index = closingBracket(text, index + 1) ?? text.length;
  }
  return text.length;
}

// What may come right before an expression: there, a slash opens a regular expression; anywhere else it divides.
const BEFORE_AN_EXPRESSION = '(,=:[!&|?{};';
// A property named like a keyword (`x.in`) is a value: the keyword counts only where no `.` or `#` reaches it.
const KEYWORDS_BEFORE_AN_EXPRESSION = /(?:^|[^\w$.#])(?:return|typeof|case|do|else|in|of|new|delete|void|throw|instanceof|yield|await)$/;

/**
 * Where the regular expression literal opened by the slash at `opening` closes; undefined when that slash divides.
 * Its quotes are text: read as strings, `/^the "([^"]*)"$/` would end the call at its first quote.
 */
export function endOfRegularExpression(text: string, opening: number): number | undefined {
  if (text[opening] !== '/' || '/*'.includes(text[opening + 1] ?? '') || !opensAnExpression(text, opening)) return undefined;
  let inClass = false;
  for (let index = opening + 1; index < text.length; index += 1) {
    const character = text[index];
    if (character === '\\') index += 1;
    else if (character === '\n') return undefined;
    else if (inClass) inClass = character !== ']';
    else if (character === '[') inClass = true;
    else if (character === '/') return index;
  }
  return undefined;
}

/** Where a comment opened at `opening` ends: a line comment at the end of its line, a block comment past its close. */
function endOfComment(text: string, opening: number): number | undefined {
  if (text[opening + 1] === '/') {
    const lineEnd = text.indexOf('\n', opening);
    return lineEnd === -1 ? text.length : lineEnd - 1;
  }
  if (text[opening + 1] === '*') {
    const close = text.indexOf('*/', opening + 2);
    return close === -1 ? text.length : close + 1;
  }
  return undefined;
}

/** Whether an expression may start at `index`: after an operator or a keyword, not after a value. */
function opensAnExpression(text: string, index: number): boolean {
  let before = index - 1;
  while (before >= 0 && /\s/.test(text[before]!)) before -= 1;
  if (before < 0) return true;
  const character = text[before]!;
  // `x! / 2` divides a value asserted non-null; `!/re/.test(s)` negates a test.
  if (character === '!') return !/[\w$)\]]/.test(text[before - 1] ?? '');
  if (character === '>') return text[before - 1] === '=';
  return BEFORE_AN_EXPRESSION.includes(character) || KEYWORDS_BEFORE_AN_EXPRESSION.test(text.slice(Math.max(0, before - 11), before + 1));
}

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

function endOfString(text: string, opening: number): number {
  for (let index = opening + 1; index < text.length; index += 1) {
    if (text[index] === '\\') index += 1;
    else if (text[index] === text[opening]) return index;
  }
  return text.length;
}
