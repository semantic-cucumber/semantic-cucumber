// The spaces JavaScript reads as `\s` beyond those Java reads as such: written out, both see the same.
const SPACES_BEYOND_JAVA = '\\u00A0\\u1680\\u2000-\\u200A\\u2028\\u2029\\u202F\\u205F\\u3000\\uFEFF';
const FLAGS_READ_ALIKE = ['i', 'm', 's'];
// They only say where the next search starts, which one test of a text never uses.
const FLAGS_WITHOUT_EFFECT = ['g', 'y'];
// The escaped letters both read alike; any other is a letter in JavaScript and a construction, or an error, in Java.
const LETTERS_ESCAPED_ALIKE = new Set(['d', 'D', 'w', 'W', 's', 'S', 'b', 'B', 't', 'n', 'r', 'f', 'u', 'x', 'c', 'k']);
// What must follow them for both to read the same: Java refuses less, or reads another character.
const COMPLETED_ESCAPES: Readonly<Record<string, RegExp>> = { x: /^[0-9A-Fa-f]{2}/, u: /^[0-9A-Fa-f]{4}/, c: /^[A-Z]/, k: /^<[A-Za-z][A-Za-z0-9]*>/ };

/** An expression as the JSONPath of WireMock reads it the way JavaScript does, or why it cannot be written so. */
export type WireMockExpression = { readonly literal: string } | { readonly refusal: string };

/**
 * The expression for a JSONPath of WireMock, which matches the whole text where JavaScript looks within it: wrapped,
 * both read "contains". `i` goes with `u`, Java folding the case of ASCII letters alone otherwise.
 */
export function wireMockExpressionOf(expression: RegExp): WireMockExpression {
  const unread = [...expression.flags].find((flag) => !FLAGS_READ_ALIKE.includes(flag) && !FLAGS_WITHOUT_EFFECT.includes(flag));
  if (unread !== undefined) return { refusal: `the flag ${unread} does not mean the same in WireMock as in JavaScript. Write the expression with the flags i, m or s only` };
  const source = javaSourceOf(expression.source);
  if ('refusal' in source) return source;
  const flags = [...expression.flags].filter((flag) => FLAGS_READ_ALIKE.includes(flag)).join('').replace('i', 'iu');
  return { literal: `/[\\s\\S]*(?:${source.literal})[\\s\\S]*/${flags}` };
}

function javaSourceOf(source: string): WireMockExpression {
  let written = '';
  let classOpenedAt: number | undefined;
  for (let index = 0; index < source.length; index += 1) {
    const character = source[index]!;
    if (character === '\\') {
      const escaped = source[index + 1] ?? '';
      index += 1;
      const refusal = escapeRefusal(source, index, classOpenedAt);
      if (refusal !== undefined) return { refusal };
      written += javaEscapeOf(escaped, classOpenedAt !== undefined);
      continue;
    }
    if (classOpenedAt === undefined) {
      const refusal = outsideClassRefusal(source, index);
      if (refusal !== undefined) return { refusal };
      if (character === '[') classOpenedAt = index;
      written += character === '/' ? '\\/' : character;
      continue;
    }
    const refusal = classRefusal(source, index, classOpenedAt);
    if (refusal !== undefined) return { refusal };
    if (character === ']') classOpenedAt = undefined;
    written += character === '/' ? '\\/' : character;
  }
  return { literal: written };
}

// `\0` names nothing in Java; around the spaces written out for `\s`, a dash would make a range of them.
function escapeRefusal(source: string, index: number, classOpenedAt: number | undefined): string | undefined {
  const escaped = source[index] ?? '';
  if (escaped === '0' || (/[A-Za-z]/.test(escaped) && !LETTERS_ESCAPED_ALIKE.has(escaped))) return `\\${escaped} does not mean the same in WireMock as in JavaScript`;
  const completion = COMPLETED_ESCAPES[escaped];
  if (completion !== undefined && !completion.test(source.slice(index + 1))) return `\\${escaped} is not complete, and WireMock reads it otherwise than JavaScript`;
  if (classOpenedAt === undefined) return undefined;
  if (escaped === 'b') return '\\b within a class of characters is refused by WireMock';
  if (escaped === 'S') return '\\S within a class of characters cannot be written the same for WireMock';
  const dashAfter = source[index + 1] === '-' && source[index + 2] !== ']';
  const dashBefore = source[index - 2] === '-' && index - 2 > classOpenedAt + 1;
  if (escaped === 's' && (dashAfter || dashBefore)) return '\\s beside a dash within a class of characters cannot be written the same for WireMock';
  return undefined;
}

function javaEscapeOf(escaped: string, withinAClass: boolean): string {
  if (escaped === 's') return withinAClass ? `\\s${SPACES_BEYOND_JAVA}` : `[\\s${SPACES_BEYOND_JAVA}]`;
  if (escaped === 'S') return `[^\\s${SPACES_BEYOND_JAVA}]`;
  return `\\${escaped}`;
}

// Java reads `[` and `&&` within a class as a union and an intersection, and refuses an empty class JavaScript allows.
function classRefusal(source: string, index: number, classOpenedAt: number): string | undefined {
  const character = source[index];
  if (character === '[') return 'a [ within a class of characters is a union in WireMock, and a character in JavaScript';
  if (character === '&' && source[index + 1] === '&') return '&& within a class of characters is an intersection in WireMock, and two characters in JavaScript';
  const opening = source.slice(classOpenedAt, index);
  if (character === ']' && opening === '[') return '[] matches no character in JavaScript, and is refused by WireMock';
  if (character === ']' && opening === '[^') return '[^] is refused by WireMock. Write [\\s\\S] for any character';
  return undefined;
}

// A brace that opens no repetition is a character in JavaScript and an error in Java, as is a group named with _ or $.
function outsideClassRefusal(source: string, index: number): string | undefined {
  const rest = source.slice(index);
  if (rest.startsWith('{') && !/^\{\d+(,\d*)?\}/.test(rest)) return 'a { that opens no repetition is refused by WireMock. Write \\{ for the character';
  const named = /^\(\?<([^=!][^>]*)>/.exec(rest);
  if (named !== null && !/^[A-Za-z][A-Za-z0-9]*$/.test(named[1]!)) return `the group name ${named[1]} is refused by WireMock, which takes letters and digits only`;
  return undefined;
}
