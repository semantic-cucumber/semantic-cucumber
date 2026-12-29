/**
 * Comments blanked, and the inside of strings, templates and regular expressions, their delimiters kept: every bracket
 * left is one of the code, and what precedes a line still tells whether a value ends there. Lengths and lines are kept.
 */
export function blankTokens(content: string): string {
  const blankInside = (token: string) => `${token[0]}${blank(token.slice(1, -1))}${token.length > 1 ? token.at(-1) : ''}`;
  return rewriteTokens(content, (token, isComment) => (isComment ? blank(token) : blankInside(token)), (kept) => kept);
}

/**
 * Every comment of a whole file, the `/*` or backtick a regular expression holds opening nothing: `blankEveryComment`,
 * which reads fragments, would blank all that follows one. Whether a slash opens one is read in what is already
 * blanked, a comment before it saying nothing of the code.
 */
export function blankCommentTokens(content: string): string {
  return rewriteTokens(content, (token, isComment) => (isComment ? blank(token) : token), (kept) => kept);
}

/** Each string, template, regular expression and comment rewritten at the same length, the rest kept. */
function rewriteTokens(content: string, rewrite: (token: string, isComment: boolean) => string, codeBefore: (kept: string) => string): string {
  let kept = '';
  for (let index = 0; index < content.length; index += 1) {
    const end = endOfTokenAt(content, index, codeBefore(kept));
    if (end === undefined) {
      kept += content[index];
      continue;
    }
    kept += rewrite(content.slice(index, end + 1), content[index] === '/' && endOfComment(content, index) !== undefined);
    index = end;
  }
  return kept;
}

function endOfTokenAt(text: string, index: number, codeBefore = text): number | undefined {
  const char = text[index];
  if (char === "'" || char === '"') return endOfString(text, index);
  if (char === '`') return endOfTemplate(text, index);
  if (char === '/') return endOfComment(text, index) ?? endOfRegularExpression(text, index, codeBefore);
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

export const KEYWORDS_BEFORE_AN_EXPRESSION: readonly string[] = ['return', 'typeof', 'case', 'do', 'else', 'in', 'of', 'new', 'delete', 'void', 'throw', 'instanceof', 'yield', 'await'];

// What may come right before an expression: there, a slash opens a regular expression; anywhere else it divides.
const BEFORE_AN_EXPRESSION = '(,=:[!&|?{};';
// A property named like a keyword (`x.in`) is a value: the keyword counts only where no `.` or `#` reaches it.
const ENDS_WITH_A_KEYWORD_BEFORE_AN_EXPRESSION = new RegExp(String.raw`(?:^|[^\w$.#])(?:${KEYWORDS_BEFORE_AN_EXPRESSION.join('|')})$`);

/**
 * Where the regular expression literal opened by the slash at `opening` closes; undefined when that slash divides.
 * Its quotes are text: read as strings, `/^the "([^"]*)"$/` would end the call at its first quote.
 */
export function endOfRegularExpression(text: string, opening: number, codeBefore = text): number | undefined {
  if (text[opening] !== '/' || '/*'.includes(text[opening + 1] ?? '') || !opensAnExpression(codeBefore, opening)) return undefined;
  return closingSlashOf(text, opening);
}

/** Where the regular expression opened by the slash at `opening` closes, its flags left out; undefined when its line ends first. */
export function closingSlashOf(text: string, opening: number): number | undefined {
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
export function endOfComment(text: string, opening: number): number | undefined {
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
  // `count++ / 2` divides the value the operator follows.
  if (character === '+' || character === '-') return text[before - 1] !== character;
  return BEFORE_AN_EXPRESSION.includes(character) || ENDS_WITH_A_KEYWORD_BEFORE_AN_EXPRESSION.test(text.slice(Math.max(0, before - 11), before + 1));
}

const CLOSING_OF: Readonly<Record<string, string>> = { '(': ')', '{': '}' };

// Only the bracket opened is counted: the others sit in what a token passes over, or pair up within it.
export function closingBracket(text: string, opening: number): number | undefined {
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

export function endOfString(text: string, opening: number): number {
  for (let index = opening + 1; index < text.length; index += 1) {
    if (text[index] === '\\') index += 1;
    else if (text[index] === text[opening]) return index;
  }
  return text.length;
}

function blank(text: string): string {
  return text.replace(/[^\r\n]/g, ' ');
}
