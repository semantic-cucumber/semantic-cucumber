import path from 'node:path';
import { diskSources, type ProjectSources } from './project-sources';
import { blankComments } from './source-text';

/**
 * What the analysis reads of a value written in the source: the strings it denotes, followed through
 * constants; a value a function computes, refused; or one it cannot follow (a `let`, a package, a parameter).
 */
export type ValueReading =
  | { readonly kind: 'values'; readonly values: readonly string[] }
  | { readonly kind: 'call' }
  | { readonly kind: 'unfollowed' };

const CALL: ValueReading = { kind: 'call' };
const UNFOLLOWED: ValueReading = { kind: 'unfollowed' };
const MAXIMUM_DEPTH = 24;

/** An expression and the file it is written in, which its names refer to. */
interface Located {
  readonly expression: string;
  readonly file: string;
  readonly isEnum?: boolean;
}

/** Reads the strings an expression of `file` denotes, without running anything; `source` when already read. */
export function readConstantValues(expression: string, file: string, source?: string, sources: ProjectSources = diskSources): ValueReading {
  return new ConstantReader(sources, source === undefined ? undefined : { file, source }).read({ expression, file }, 0);
}

/** Whether an expression is a function itself, a callback rather than a value. */
export function isFunctionExpression(expression: string): boolean {
  return /^(?:async\s+)?(?:function\b|\([^)]*\)\s*(?::[^=]+)?=>|[\p{L}_$][\p{L}\p{N}_$]*\s*=>)/u.test(withoutTypeAssertion(expression));
}

class ConstantReader {
  private readonly sources = new Map<string, string | undefined>();

  constructor(
    private readonly project: ProjectSources,
    known?: { readonly file: string; readonly source: string },
  ) {
    if (known !== undefined) this.sources.set(known.file, blankComments(known.source));
  }

  read(located: Located, depth: number): ValueReading {
    if (depth > MAXIMUM_DEPTH) return UNFOLLOWED;
    const expression = withoutTypeAssertion(located.expression);
    if (computesByCall(expression)) return CALL;

    const literal = stringLiteral(expression);
    if (literal !== undefined) return values([literal]);
    if (expression.startsWith('`')) return this.readTemplate({ ...located, expression }, depth);
    if (expression.startsWith('[') && expression.endsWith(']')) return this.readArray({ ...located, expression }, depth);

    const names = namePath(expression);
    if (names === undefined) return UNFOLLOWED;
    const denoted = this.denote(names, located.file, depth);
    return denoted === undefined || denoted.isEnum === true ? UNFOLLOWED : this.read(denoted, depth + 1);
  }

  private readTemplate(located: Located, depth: number): ValueReading {
    const parts = templateParts(located.expression);
    if (parts === undefined) return UNFOLLOWED;
    let text = '';
    for (const part of parts) {
      if (part.kind === 'text') {
        text += part.text;
        continue;
      }
      const hole = this.read({ expression: part.text, file: located.file }, depth + 1);
      if (hole.kind !== 'values') return hole;
      if (hole.values.length !== 1) return UNFOLLOWED;
      text += hole.values[0];
    }
    return values([text]);
  }

  private readArray(located: Located, depth: number): ValueReading {
    const read: string[] = [];
    for (const item of splitTopLevel(located.expression.slice(1, -1))) {
      const element = item.startsWith('...') ? item.slice(3) : item;
      const reading = this.read({ expression: element, file: located.file }, depth + 1);
      if (reading.kind !== 'values') return reading;
      read.push(...reading.values);
    }
    return values(read);
  }

  /** The expression a dotted name stands for: its declaration, then each member in turn. */
  private denote(names: readonly string[], file: string, depth: number): Located | undefined {
    const [first, ...members] = names;
    if (first === undefined) return undefined;
    let current = this.bindingOf(first, file, depth);
    for (const member of members) {
      if (current === undefined) return undefined;
      current = this.memberOf(current, member, depth);
    }
    return current;
  }

  private memberOf(owner: Located, member: string, depth: number): Located | undefined {
    if (owner.isEnum === true) return enumMember(owner, member);
    const expression = withoutTypeAssertion(owner.expression);
    const names = namePath(expression);
    if (names !== undefined) {
      const denoted = depth > MAXIMUM_DEPTH ? undefined : this.denote(names, owner.file, depth + 1);
      return denoted === undefined ? undefined : this.memberOf(denoted, member, depth + 1);
    }
    if (!expression.startsWith('{') || !expression.endsWith('}')) return undefined;
    return this.propertyOf({ expression, file: owner.file }, member, depth);
  }

  private propertyOf(objectLiteral: Located, member: string, depth: number): Located | undefined {
    const entries = splitTopLevel(objectLiteral.expression.slice(1, -1));
    for (const entry of [...entries].reverse()) {
      if (entry.startsWith('...')) {
        const spread = this.memberOf({ expression: entry.slice(3), file: objectLiteral.file }, member, depth + 1);
        if (spread !== undefined) return spread;
        continue;
      }
      const property = /^(?:(['"])(.+?)\1|([\p{L}_$][\p{L}\p{N}_$]*))\s*(?::([\s\S]*))?$/u.exec(entry);
      if (property === null || (property[2] ?? property[3]) !== member) continue;
      return { expression: property[4] ?? member, file: objectLiteral.file };
    }
    return undefined;
  }

  /** Where a name of `file` is declared: a `const`, an `enum`, or an import from a file of the project. */
  private bindingOf(name: string, file: string, depth: number): Located | undefined {
    const source = this.sourceOf(file);
    if (source === undefined || depth > MAXIMUM_DEPTH) return undefined;
    const escaped = escapeForRegExp(name);

    const constant = new RegExp(`(?:^|[\\s;{}])const\\s+${escaped}\\s*(?::[^=;]+)?=(?!>)`, 'u').exec(source);
    if (constant !== null) {
      const start = constant.index + constant[0].length;
      return { expression: source.slice(start, endOfStatement(source, start)).trim(), file };
    }

    const enumeration = new RegExp(`(?:^|[\\s;{}])(?:const\\s+)?enum\\s+${escaped}\\s*\\{`, 'u').exec(source);
    if (enumeration !== null) {
      const opening = enumeration.index + enumeration[0].length - 1;
      return { expression: source.slice(opening, closingOf(source, opening) + 1), file, isEnum: true };
    }

    for (const imported of importsOf(source)) {
      if (imported.local !== name) continue;
      const target = moduleFile(imported.from, file, this.project);
      return target === undefined ? undefined : this.exportedBinding(imported.exported, target, depth + 1);
    }
    return undefined;
  }

  private exportedBinding(name: string, file: string, depth: number): Located | undefined {
    const own = this.bindingOf(name, file, depth);
    if (own !== undefined) return own;
    const source = this.sourceOf(file);
    if (source === undefined) return undefined;

    for (const forwarded of reexportsOf(source)) {
      if (forwarded.exported !== name) continue;
      if (forwarded.from === undefined) return this.bindingOf(forwarded.local, file, depth + 1);
      const target = moduleFile(forwarded.from, file, this.project);
      return target === undefined ? undefined : this.exportedBinding(forwarded.local, target, depth + 1);
    }
    for (const match of source.matchAll(/export\s*\*\s*from\s*(['"])([^'"]+)\1/g)) {
      const target = moduleFile(match[2] ?? '', file, this.project);
      const found = target === undefined ? undefined : this.exportedBinding(name, target, depth + 1);
      if (found !== undefined) return found;
    }
    return undefined;
  }

  private sourceOf(file: string): string | undefined {
    if (!this.sources.has(file)) {
      let source: string | undefined;
      try {
        source = blankComments(this.project.read(file));
      } catch {
        source = undefined;
      }
      this.sources.set(file, source);
    }
    return this.sources.get(file);
  }
}

function values(read: readonly string[]): ValueReading {
  return { kind: 'values', values: read };
}

function enumMember(enumeration: Located, member: string): Located | undefined {
  for (const entry of splitTopLevel(enumeration.expression.slice(1, -1))) {
    const declared = /^(?:(['"])(.+?)\1|([\p{L}_$][\p{L}\p{N}_$]*))\s*=\s*([\s\S]+)$/u.exec(entry);
    if (declared !== null && (declared[2] ?? declared[3]) === member) return { expression: declared[4] ?? '', file: enumeration.file };
  }
  return undefined;
}

function withoutTypeAssertion(expression: string): string {
  let current = expression.trim();
  for (;;) {
    const stripped = beforeAssertion(current);
    const unwrapped = stripped.startsWith('(') && closingOf(stripped, 0) === stripped.length - 1 ? stripped.slice(1, -1).trim() : stripped;
    if (unwrapped === current) return current;
    current = unwrapped;
  }
}

// The words "as" or "satisfies" inside a string assert nothing.
function beforeAssertion(expression: string): string {
  for (const keyword of expression.matchAll(/\s(?=(?:as|satisfies)\s)/g)) {
    const assertion = /^\s(?:as|satisfies)\s+[\p{L}\p{N}_$.<>[\]\s,'"|]+$/u;
    if (!isInsideLiteral(expression, keyword.index) && assertion.test(expression.slice(keyword.index))) return expression.slice(0, keyword.index).trim();
  }
  return expression;
}

function isInsideLiteral(expression: string, position: number): boolean {
  for (let index = 0; index < position; index += 1) {
    const char = expression[index];
    if (char !== "'" && char !== '"' && char !== '`') continue;
    index = endOfLiteral(expression, index);
    if (index >= position) return true;
  }
  return false;
}

function computesByCall(expression: string): boolean {
  const shape = blankLiterals(expression);
  return /[\p{L}\p{N}_$\])]\s*\(/u.test(shape) || /=>/.test(shape) || /\bnew\s/.test(shape);
}

function stringLiteral(expression: string): string | undefined {
  const quoted = /^(['"])((?:(?!\1)[^\\]|\\.)*)\1$/s.exec(expression);
  return quoted === null ? undefined : (quoted[2] ?? '').replace(/\\(.)/g, '$1');
}

function namePath(expression: string): string[] | undefined {
  const name = String.raw`[\p{L}_$][\p{L}\p{N}_$]*`;
  const member = String.raw`(?:\s*\??\.\s*${name}|\s*\[\s*(['"])[^'"]+\1\s*\])`;
  if (!new RegExp(`^${name}${member}*$`, 'u').test(expression)) return undefined;
  return [...expression.matchAll(new RegExp(String.raw`${name}|\[\s*(['"])([^'"]+)\1\s*\]`, 'gu'))].map((match) => match[2] ?? match[0]);
}

type TemplatePart = { readonly kind: 'text' | 'hole'; readonly text: string };

function templateParts(expression: string): TemplatePart[] | undefined {
  if (!expression.endsWith('`') || expression.length < 2) return undefined;
  const parts: TemplatePart[] = [];
  let text = '';
  for (let index = 1; index < expression.length - 1; index += 1) {
    const char = expression[index];
    if (char === '\\') {
      text += expression[index + 1] ?? '';
      index += 1;
    } else if (char === '$' && expression[index + 1] === '{') {
      const closing = closingOf(expression, index + 1);
      if (closing < 0) return undefined;
      parts.push({ kind: 'text', text }, { kind: 'hole', text: expression.slice(index + 2, closing) });
      text = '';
      index = closing;
    } else {
      text += char;
    }
  }
  parts.push({ kind: 'text', text });
  return parts;
}

/** The expression's text with each string's characters blanked, a template's holes kept: what is code, and only that. */
function blankLiterals(expression: string): string {
  let shape = '';
  for (let index = 0; index < expression.length; index += 1) {
    const char = expression[index] ?? '';
    if (char === "'" || char === '"' || char === '`') {
      const end = endOfLiteral(expression, index);
      const literal = expression.slice(index, end + 1);
      shape += char === '`' ? blankTemplate(literal) : ' '.repeat(literal.length);
      index = end;
    } else {
      shape += char;
    }
  }
  return shape;
}

function blankTemplate(template: string): string {
  const parts = templateParts(template);
  if (parts === undefined) return ' '.repeat(template.length);
  return parts.map((part) => (part.kind === 'hole' ? ` ${blankLiterals(part.text)} ` : ' '.repeat(part.text.length))).join(' ');
}

/** The index of a string's or a template's closing quote, the template's holes skipped. */
export function endOfLiteral(source: string, opening: number): number {
  const quote = source[opening];
  for (let index = opening + 1; index < source.length; index += 1) {
    const char = source[index];
    if (char === '\\') index += 1;
    else if (quote === '`' && char === '$' && source[index + 1] === '{') index = Math.max(closingOf(source, index + 1), index);
    else if (char === quote) return index;
  }
  return source.length - 1;
}

/** The index of the bracket closing the one at `opening`, strings skipped; -1 when it is never closed. */
export function closingOf(source: string, opening: number): number {
  let depth = 0;
  for (let index = opening; index < source.length; index += 1) {
    const char = source[index] ?? '';
    if (char === "'" || char === '"' || char === '`') index = endOfLiteral(source, index);
    else if ('([{'.includes(char)) depth += 1;
    else if (')]}'.includes(char)) {
      depth -= 1;
      if (depth === 0) return index;
    }
  }
  return -1;
}

/** The items of a list's inside, split on its top-level commas; empty items dropped. */
export function splitTopLevel(inside: string): string[] {
  const items: string[] = [];
  let depth = 0;
  let start = 0;
  for (let index = 0; index < inside.length; index += 1) {
    const char = inside[index] ?? '';
    if (char === "'" || char === '"' || char === '`') index = endOfLiteral(inside, index);
    else if ('([{'.includes(char)) depth += 1;
    else if (')]}'.includes(char)) depth -= 1;
    else if (char === ',' && depth === 0) {
      items.push(inside.slice(start, index));
      start = index + 1;
    }
  }
  items.push(inside.slice(start));
  return items.map((item) => item.trim()).filter((item) => item !== '');
}

/** Where the statement starting at `start` ends: a top-level `;`, or a line break the next line does not continue. */
function endOfStatement(source: string, start: number): number {
  let depth = 0;
  for (let index = start; index < source.length; index += 1) {
    const char = source[index] ?? '';
    if (char === "'" || char === '"' || char === '`') index = endOfLiteral(source, index);
    else if ('([{'.includes(char)) depth += 1;
    else if (')]}'.includes(char)) {
      if (depth === 0) return index;
      depth -= 1;
    } else if (depth === 0 && char === ';') return index;
    else if (depth === 0 && char === '\n' && source.slice(start, index).trim() !== '' && !continuesOnNextLine(source.slice(index + 1))) return index;
  }
  return source.length;
}

function continuesOnNextLine(rest: string): boolean {
  return /^\s*(?:[.?:+\-*/|&,]|as\b|satisfies\b)/.test(rest);
}

interface ImportedName {
  readonly local: string;
  readonly exported: string;
  readonly from: string;
}

function importsOf(source: string): ImportedName[] {
  return [...source.matchAll(/import\s+(?:type\s+)?(?:[\p{L}_$][\p{L}\p{N}_$]*\s*,\s*)?\{([^}]*)\}\s*from\s*(['"])([^'"]+)\2/gu)].flatMap((match) =>
    renamingsOf(match[1] ?? '').map(({ original, alias }) => ({ local: alias, exported: original, from: match[3] ?? '' })),
  );
}

interface ForwardedName {
  readonly local: string;
  readonly exported: string;
  readonly from?: string;
}

function reexportsOf(source: string): ForwardedName[] {
  return [...source.matchAll(/export\s+(?:type\s+)?\{([^}]*)\}(?:\s*from\s*(['"])([^'"]+)\2)?/g)].flatMap((match) =>
    renamingsOf(match[1] ?? '').map(({ original, alias }) => ({
      local: original,
      exported: alias,
      ...(match[3] === undefined ? {} : { from: match[3] }),
    })),
  );
}

/** The `original as alias` entries of an import's or an export's braces. */
function renamingsOf(braces: string): { original: string; alias: string }[] {
  return splitTopLevel(braces).flatMap((entry) => {
    const named = /^(?:type\s+)?([\p{L}_$][\p{L}\p{N}_$]*)(?:\s+as\s+([\p{L}_$][\p{L}\p{N}_$]*))?$/u.exec(entry);
    return named === null ? [] : [{ original: named[1] ?? '', alias: named[2] ?? named[1] ?? '' }];
  });
}

/** The file of the project a relative import names; a package is not followed. */
function moduleFile(specifier: string, fromFile: string, project: ProjectSources): string | undefined {
  if (!specifier.startsWith('.')) return undefined;
  const base = path.resolve(path.dirname(fromFile), specifier);
  const candidates = [
    base,
    `${base}.ts`,
    `${base}.tsx`,
    `${base}.mts`,
    base.replace(/\.(?:m?js)$/, '.ts'),
    path.join(base, 'index.ts'),
  ];
  return candidates.find((candidate) => project.isFile(candidate));
}

function escapeForRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** An argument as written in a call, and where it starts in the source. */
export interface WrittenArgument {
  readonly text: string;
  readonly offset: number;
}

/** The arguments written from `from` up to the call's closing parenthesis, split on their top-level commas. */
export function argumentsUntilClose(source: string, from: number): WrittenArgument[] {
  const written: WrittenArgument[] = [];
  let depth = 0;
  let start = from;
  const push = (end: number): void => {
    const raw = source.slice(start, end);
    const text = raw.trim();
    if (text !== '') written.push({ text, offset: start + raw.indexOf(text) });
  };
  for (let index = from; index < source.length; index += 1) {
    const char = source[index] ?? '';
    if (char === "'" || char === '"' || char === '`') index = endOfLiteral(source, index);
    else if ('([{'.includes(char)) depth += 1;
    else if (')]}'.includes(char)) {
      if (depth === 0) {
        push(index);
        return written;
      }
      depth -= 1;
    } else if (char === ',' && depth === 0) {
      push(index);
      start = index + 1;
    }
  }
  return written;
}
