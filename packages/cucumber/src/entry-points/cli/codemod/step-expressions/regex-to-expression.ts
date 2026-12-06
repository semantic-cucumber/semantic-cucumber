/** Why a regular expression stays as it is: converting it would change what it matches. */
export type KeptReason = 'unanchored' | 'flags' | 'construct';

export type ExpressionConversion =
  | { readonly converted: true; readonly expression: string; readonly parameterTypes: readonly string[] }
  | { readonly converted: false; readonly reason: KeptReason; readonly detail?: string };

/** The captures a Cucumber expression says with a parameter type, written as suites write them. */
const PARAMETERS: readonly { readonly capture: string; readonly type: string }[] = [
  { capture: '"([^"]*)"', type: 'string' },
  { capture: '"(.*)"', type: 'string' },
  { capture: "'([^']*)'", type: 'string' },
  { capture: "'(.*)'", type: 'string' },
  { capture: '(-?\\d+)', type: 'int' },
  { capture: '(\\d+)', type: 'int' },
  // The anonymous parameter matches `.*` and passes the text through, like the capture.
  { capture: '(.*)', type: '' },
];

/** Escapes that only name a character: everything else (`\d`, `\s`, `\b`…) is a class or an assertion. */
const LITERAL_ESCAPES = new Set([...'.?*+()[]{}|/\\^$-:"\'!#,= ']);
const REGEX_SPECIALS = new Set([...'.*+?|[]{}()^$']);
const EXPRESSION_SPECIALS = new Set([...'(){}/\\']);

/**
 * The Cucumber expression a step's regular expression amounts to, or why it has none. Only what is
 * equivalent is converted: anchored on both ends (an expression always matches the whole step), no
 * flag, and made of literal text, the usual captures, optional text and word alternatives.
 */
export function toCucumberExpression(pattern: string, flags: string): ExpressionConversion {
  if (flags !== '') return { converted: false, reason: 'flags', detail: flags };
  if (!pattern.startsWith('^') || !pattern.endsWith('$') || pattern.endsWith('\\$')) return { converted: false, reason: 'unanchored' };

  const body = pattern.slice(1, -1);
  let expression = '';
  const parameterTypes: string[] = [];
  let index = 0;

  while (index < body.length) {
    const parameter = PARAMETERS.find(({ capture }) => body.startsWith(capture, index));
    if (parameter !== undefined) {
      expression += `{${parameter.type}}`;
      parameterTypes.push(parameter.type);
      index += parameter.capture.length;
      continue;
    }

    const step = nextPiece(body, index, expression);
    if (step === undefined) return { converted: false, reason: 'construct', detail: constructAt(body, index) };
    expression += step.text;
    index = step.next;
  }
  return { converted: true, expression, parameterTypes };
}

/** One piece of literal text, optional text or alternatives, from `index`; undefined for anything else. */
function nextPiece(body: string, index: number, before: string): { readonly text: string; readonly next: number } | undefined {
  const char = body[index] ?? '';
  if (char === '\\') {
    const escaped = body[index + 1] ?? '';
    return LITERAL_ESCAPES.has(escaped) ? { text: literal(escaped), next: index + 2 } : undefined;
  }
  if (body.startsWith('(?:', index)) return group(body, index, before);
  if (/[A-Za-z]/.test(char) && body[index + 1] === '?') return { text: `(${char})`, next: index + 2 };
  if (REGEX_SPECIALS.has(char)) return undefined;
  return { text: literal(char), next: index + 1 };
}

/** `(?:s)?` is optional text; `(?:is|are)`, a whole word among others, is an alternative. */
function group(body: string, index: number, before: string): { readonly text: string; readonly next: number } | undefined {
  const close = body.indexOf(')', index);
  if (close === -1) return undefined;
  const content = body.slice(index + 3, close);
  if (!/^[\w' -]+(\|[\w' -]+)*$/.test(content)) return undefined;

  if (body[close + 1] === '?') return /\s/.test(content) || content.includes('|') ? undefined : { text: `(${content})`, next: close + 2 };

  const alternatives = content.split('|');
  const after = body[close + 1];
  const wholeWord = (before === '' || before.endsWith(' ')) && (after === undefined || after === ' ');
  if (alternatives.length < 2 || !wholeWord || alternatives.some((word) => /\s/.test(word))) return undefined;
  return { text: alternatives.map((word) => [...word].map(literal).join('')).join('/'), next: close + 1 };
}

function literal(char: string): string {
  return EXPRESSION_SPECIALS.has(char) ? `\\${char}` : char;
}

/** The construct that stopped the conversion, to name it: a group with its quantifier, a character otherwise. */
function constructAt(body: string, index: number): string {
  if (body[index] !== '(') return body.slice(index, index + (body[index] === '\\' ? 2 : 1));
  const close = body.indexOf(')', index);
  if (close === -1) return body.slice(index);
  const quantifier = /[?*+]/.test(body[close + 1] ?? '') ? 1 : 0;
  return body.slice(index, close + 1 + quantifier);
}

/** The expression as a TypeScript string literal, in the quotes that need no escaping when possible. */
export function expressionLiteral(expression: string): string {
  const quote = expression.includes("'") && !expression.includes('"') ? '"' : "'";
  const escaped = expression.replace(/\\/g, '\\\\').replace(new RegExp(quote, 'g'), `\\${quote}`);
  return `${quote}${escaped}${quote}`;
}
