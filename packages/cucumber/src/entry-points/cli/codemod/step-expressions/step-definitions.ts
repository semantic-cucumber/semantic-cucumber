import { TYPE_ARGUMENTS } from '../../../../analysis/sources/source-text';

/** A step definition whose phrase is a regular expression literal, where it sits in its source. */
export interface RegexStepDefinition {
  /** The offsets of the literal, `/` to the last flag. */
  readonly start: number;
  readonly end: number;
  readonly line: number;
  readonly pattern: string;
  readonly flags: string;
}

const STEP_CALL = new RegExp(String.raw`\b(?:Given|When|Then|And|But|defineStep)${TYPE_ARGUMENTS}\s*\(\s*/`, 'g');

/** The step definitions of a source written with a regular expression literal, in order. */
export function regexStepDefinitions(source: string): RegexStepDefinition[] {
  const found: RegexStepDefinition[] = [];
  for (const call of source.matchAll(STEP_CALL)) {
    const start = (call.index ?? 0) + call[0].length - 1;
    const literal = regexLiteralAt(source, start);
    if (literal === undefined) continue;
    found.push({ start, end: literal.end, line: source.slice(0, start).split('\n').length, pattern: literal.pattern, flags: literal.flags });
  }
  return found;
}

/** The literal opening at `start`: a `/` inside a character class does not close it. */
function regexLiteralAt(source: string, start: number): { readonly pattern: string; readonly flags: string; readonly end: number } | undefined {
  let inClass = false;
  for (let index = start + 1; index < source.length; index += 1) {
    const char = source[index];
    if (char === '\n') return undefined;
    if (char === '\\') {
      index += 1;
      continue;
    }
    if (char === '[') inClass = true;
    else if (char === ']') inClass = false;
    else if (char === '/' && !inClass) {
      const flags = /^[a-z]*/.exec(source.slice(index + 1))?.[0] ?? '';
      return { pattern: source.slice(start + 1, index), flags, end: index + 1 + flags.length };
    }
  }
  return undefined;
}
