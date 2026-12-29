import { CUCUMBER_MODULE, SEMANTIC_CUCUMBER_MODULE } from '../../support/module-specifier';
import { importsOf, type ImportedName, type ImportsOfAFile, type NamedBindings, type WrittenImport } from './written-imports';

/**
 * Small, conservative edits of a TypeScript source: each one finds the exact shape it expects,
 * or gives up (`undefined`) so the caller prints the line to add instead of guessing.
 */

const PAIRS: Readonly<Record<string, string>> = { '{': '}', '[': ']', '(': ')' };

/** The index of the bracket closing the one at `opening`, skipping strings and comments. */
export function closingIndex(source: string, opening: number): number | undefined {
  const stack: string[] = [];
  for (let index = opening; index < source.length; index += 1) {
    const char = source[index] ?? '';
    if (char === "'" || char === '"' || char === '`') {
      index = endOfString(source, index);
      continue;
    }
    if (char === '/' && source[index + 1] === '/') {
      index = source.indexOf('\n', index);
      if (index === -1) return undefined;
      continue;
    }
    if (char === '/' && source[index + 1] === '*') {
      index = source.indexOf('*/', index) + 1;
      if (index === 0) return undefined;
      continue;
    }
    const closing = PAIRS[char];
    if (closing !== undefined) stack.push(closing);
    else if (char === stack[stack.length - 1]) {
      stack.pop();
      if (stack.length === 0) return index;
    }
  }
  return undefined;
}

function endOfString(source: string, start: number): number {
  const quote = source[start];
  for (let index = start + 1; index < source.length; index += 1) {
    if (source[index] === '\\') index += 1;
    else if (source[index] === quote) return index;
  }
  return source.length;
}

/** Adds `entry` to the object or array literal opening at `opening`, in its own layout. */
export function appendEntry(source: string, opening: number, entry: string): string | undefined {
  const closing = closingIndex(source, opening);
  if (closing === undefined) return undefined;

  const body = source.slice(opening + 1, closing);
  // An object reads `{ a }`, an array `[a]`: the padding follows the literal's own.
  const pad = body.trim() === '' ? (source[opening] === '{' ? ' ' : '') : body.startsWith(' ') ? ' ' : '';
  if (body.trim() === '') return `${source.slice(0, opening + 1)}${pad}${entry}${pad}${source.slice(closing)}`;

  if (!body.includes('\n')) {
    const trimmed = body.trim().replace(/,$/, '');
    return `${source.slice(0, opening + 1)}${pad}${trimmed}, ${entry}${pad}${source.slice(closing)}`;
  }

  // Multi-line: the new entry takes the indentation of the last one, after its comma.
  const lines = body.split('\n');
  const lastEntry = [...lines].reverse().find((line) => line.trim() !== '') ?? '';
  const indent = /^\s*/.exec(lastEntry)?.[0] ?? '';
  const withComma = body.trimEnd().endsWith(',') ? body.trimEnd() : `${body.trimEnd()},`;
  const closingIndent = /\n([ \t]*)$/.exec(body)?.[1] ?? '';
  return `${source.slice(0, opening + 1)}${withComma}\n${indent}${entry}${trailingComma(lastEntry)}\n${closingIndent}${source.slice(closing)}`;
}

function trailingComma(lastEntry: string): string {
  return lastEntry.trimEnd().endsWith(',') ? ',' : '';
}

/** The opening bracket of `<property>: {` or `<property>: [` inside the literal opening at `within`. */
export function propertyOpening(source: string, within: number, property: string, bracket: '{' | '['): number | undefined {
  const closing = closingIndex(source, within);
  if (closing === undefined) return undefined;

  const pattern = new RegExp(String.raw`\b${property}\s*:\s*` + '\\' + bracket, 'g');
  pattern.lastIndex = within;
  const match = pattern.exec(source);
  if (match === null || match.index > closing) return undefined;
  return match.index + match[0].length - 1;
}

/**
 * Adds an import of a name, unless a named import of the file binds it already, through whatever path: it joins an import of its
 * module, or takes a new line in its group — packages first, then relative paths, a blank line between — in alphabetical
 * order of its path inside the group, as `import/order` sorts them, quoted as the file quotes its imports.
 *
 * A name asked of the library that the file imports from Cucumber moves to the library: its Given, When and Then
 * register a plain definition as Cucumber's do and carry the operations besides, so that `Then.Fact` written
 * in a file still importing Cucumber's `Then` is callable, the plain definitions of the file reading as before.
 */
export function addImport(source: string, name: string, specifier: string, options: { readonly typeOnly?: boolean } = {}): string {
  const typeOnly = options.typeOnly === true;
  const read = importsOf(source);
  const fromCucumber = specifier === SEMANTIC_CUCUMBER_MODULE ? importFrom(CUCUMBER_MODULE, read.imports, (bound) => bound.importedName === name && bound.localName === name) : undefined;
  if (fromCucumber !== undefined) return movedImport(source, read.imports, fromCucumber, { to: SEMANTIC_CUCUMBER_MODULE, typeOnly });
  if (read.namesBoundByRequire.includes(name) || read.imports.some((written) => binds(written, name))) return source;
  return insertedImport(source, read, name, specifier, typeOnly);
}

/**
 * One name of the file moved from the import of a module to another's, the other names staying where they are. The
 * source comes back as it was when it binds no such name from there.
 */
export function withImportMoved(source: string, localName: string, { from, to }: { readonly from: string; readonly to: string }): string {
  const { imports } = importsOf(source);
  const moved = importFrom(from, imports, (bound) => bound.localName === localName);
  return moved === undefined ? source : movedImport(source, imports, moved, { to, typeOnly: true });
}

function binds(written: WrittenImport, name: string): boolean {
  return written.defaultBinding?.name === name || written.namespaceBinding === name || written.named?.names.some((bound) => bound.localName === name) === true;
}

function insertedImport(source: string, { imports, opening, style }: ImportsOfAFile, name: string, specifier: string, typeOnly: boolean): string {
  const joined = imports.find((written) => written.specifier === specifier && joinableBy(written, typeOnly));
  if (joined?.named !== undefined) return joinedImport(source, joined, joined.named, name, typeOnly);
  const line = `import ${typeOnly ? 'type ' : ''}{ ${name} } from ${style.quote}${specifier}${style.quote}${style.semicolon}`;
  if (imports.length === 0) return firstImport(source, opening, line);
  const relative = isRelative(specifier);
  const group = imports.filter((written) => isRelative(written.specifier) === relative);
  const following = group.find((written) => written.specifier > specifier);
  if (following !== undefined) return insertAt(source, following.startWithItsDirective, `${line}\n`);
  const lastOfGroup = group.at(-1);
  if (lastOfGroup !== undefined) return insertedAfter(source, lastOfGroup, line, '\n');
  if (relative) return insertedAfter(source, imports.at(-1)!, line, '\n\n');
  return insertAt(source, imports[0]!.startWithItsDirective, `${line}\n\n`);
}

// After its line where the import ends it. Something else on that line is someone's code, or words still being typed:
// a line written after the import would take them for its own, so it goes above the import.
function insertedAfter(source: string, written: WrittenImport, line: string, parted: string): string {
  return written.endsItsLine ? insertAt(source, written.lineEnd, `${parted}${line}`) : insertAt(source, written.startWithItsDirective, `${line}\n`);
}

function firstImport(source: string, opening: ImportsOfAFile['opening'], line: string): string {
  const nothingStaysFirst = /^\uFEFF?$/.test(source.slice(0, opening.at));
  if (nothingStaysFirst) return source.length === opening.at ? `${source}${line}\n` : insertAt(source, opening.at, `${line}\n\n`);
  return insertAt(source, opening.at, opening.followedByBlankLine ? `\n\n${line}` : `\n${line}\n`);
}

// A value joining an import of types would become a type, and a name cannot be placed among none or among commented
// ones: it takes an import of its own.
function joinableBy(written: WrittenImport, typeOnly: boolean): boolean {
  return written.named !== undefined && written.named.names.length > 0 && !written.named.holdsComment && (typeOnly || !written.typeOnly);
}

/**
 * Among the names of the import, in alphabetical order. An import of one line is written again with every name in
 * that order. One of several lines keeps each name on its line: the new one stands before the first that follows it
 * when the names are kept in order, last otherwise.
 */
function joinedImport(source: string, written: WrittenImport, { open, names }: NamedBindings, name: string, typeOnly: boolean): string {
  const added = typeOnly && !written.typeOnly ? `type ${name}` : name;
  const first = names[0]!;
  const last = names.at(-1)!;
  if (!source.slice(open, last.end).includes('\n')) {
    const inOrder = [...names.map((listed) => ({ sortedBy: listed.importedName, text: source.slice(listed.start, listed.end) })), { sortedBy: name, text: added }];
    inOrder.sort((left, right) => left.sortedBy.localeCompare(right.sortedBy));
    return replacedBetween(source, first.start, last.end, inOrder.map((listed) => listed.text).join(', '));
  }
  const keptInOrder = names.every((listed, index) => index === 0 || names[index - 1]!.importedName.localeCompare(listed.importedName) <= 0);
  const following = keptInOrder ? names.find((listed) => listed.importedName.localeCompare(name) > 0) : undefined;
  const partedBy = names.length > 1 ? source.slice(first.end, names[1]!.start) : `,${source.slice(open + 1, first.start)}`;
  return following === undefined ? insertAt(source, last.end, `${partedBy}${added}`) : insertAt(source, following.start, `${added}${partedBy}`);
}

interface BoundImport {
  readonly written: WrittenImport;
  readonly named: NamedBindings;
  readonly bound: ImportedName;
}

function importFrom(specifier: string, imports: readonly WrittenImport[], isTheName: (bound: ImportedName) => boolean): BoundImport | undefined {
  for (const written of imports) {
    const bound = written.specifier === specifier ? written.named?.names.find(isTheName) : undefined;
    if (bound !== undefined && written.named !== undefined) return { written, named: written.named, bound };
  }
  return undefined;
}

/** It stays a type only where the file read it as one and the definition asks no more: a value either side makes it a value. */
function movedImport(source: string, imports: readonly WrittenImport[], moved: BoundImport, asked: { readonly to: string; readonly typeOnly: boolean }): string {
  const { written, named, bound } = moved;
  const name = bound.importedName === bound.localName ? bound.localName : `${bound.importedName} as ${bound.localName}`;
  const typeOnly = asked.typeOnly && (written.typeOnly || bound.typeOnly);
  const aloneInItsImport = named.names.length === 1 && written.defaultBinding === undefined;
  const joinsAnother = imports.some((other) => other.specifier === asked.to && joinableBy(other, typeOnly));
  // Alone in its import and with no import of its new module to join, it keeps its place: a directive above it, an import
  // played for its effect before it, stay first, and what the import says after its module stays said.
  if (aloneInItsImport && !joinsAnother) {
    const quote = source[written.specifierEnd - 1];
    const upToItsModule = `import ${typeOnly ? 'type ' : ''}{ ${name} } from ${quote}${asked.to}${quote}`;
    return replacedBetween(source, written.start, written.specifierEnd, upToItsModule);
  }
  const without = aloneInItsImport ? withoutImport(source, written) : withoutName(source, moved);
  return insertedImport(without, importsOf(without), name, asked.to, typeOnly);
}

function withoutName(source: string, { written, named, bound }: BoundImport): string {
  // The last name of an import that has a default too: the braces go, the default stays.
  if (named.names.length === 1 && written.defaultBinding !== undefined) return source.slice(0, written.defaultBinding.end) + source.slice(named.end);
  // A name alone on its line goes with its line, the others keeping theirs and their comments. The last one, written
  // without a comma, takes with it the comma that parted it from the name before.
  if (bound.ownLine !== undefined) {
    const parting = bound.commaAfter === undefined ? named.names[named.names.indexOf(bound) - 1]?.commaAfter : undefined;
    const upToItsLine = parting === undefined ? source.slice(0, bound.ownLine.start) : source.slice(0, parting) + source.slice(parting + 1, bound.ownLine.start);
    return upToItsLine + source.slice(bound.ownLine.end);
  }
  // Among names a comment stands between, no other cut is sure to spare the comment of a name that stays, nor to close
  // the one it opens: the names that stay are written anew on one line, without the comments.
  if (named.holdsComment) return replacedBetween(source, named.open, named.end, `{ ${named.names.filter((name) => name !== bound).map((name) => source.slice(name.start, name.end)).join(', ')} }`);
  const at = named.names.indexOf(bound);
  const next = named.names[at + 1];
  if (next !== undefined) return source.slice(0, bound.start) + source.slice(next.start);
  // The last name goes with the comma written after it, or with the one that parted it from the name before.
  const previous = named.names[at - 1]!;
  return bound.commaAfter === undefined ? source.slice(0, previous.end) + source.slice(bound.end) : source.slice(0, (previous.commaAfter ?? previous.end - 1) + 1) + source.slice(bound.commaAfter + 1);
}

// At the top of the file the blank lines it stood above go with it: left there, they would open the file.
function withoutImport(source: string, written: WrittenImport): string {
  // The comment that excused its line goes with it: left there, it would excuse the line that follows. It stays where
  // something else is written on that line, which it excuses too.
  const before = source.slice(0, written.endsItsLine ? written.startWithItsDirective : written.start);
  const after = source.slice(written.lineEnd).replace(/^\r?\n/, '');
  return /^\uFEFF?$/.test(before) ? before + after.replace(/^(?:[ \t]*\r?\n)+/, '') : before + after;
}

function replacedBetween(source: string, start: number, end: number, text: string): string {
  return `${source.slice(0, start)}${text}${source.slice(end)}`;
}

function isRelative(specifier: string): boolean {
  return specifier.startsWith('.');
}

function insertAt(source: string, index: number, text: string): string {
  return `${source.slice(0, index)}${text}${source.slice(index)}`;
}
