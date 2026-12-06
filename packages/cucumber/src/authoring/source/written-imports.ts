import type ts from 'typescript';
import { loadedTypeScript, type TypeScript } from './typescript-of-the-project';

export interface ImportedName {
  readonly importedName: string;
  readonly localName: string;
  readonly typeOnly: boolean;
  readonly start: number;
  readonly end: number;
  /** The comma written after it, when one is: read by the scanner, a comma in a comment being none. */
  readonly commaAfter?: number;
  /** Its line, when it stands alone on it with its comma and comments closed on that line: where it goes whole. */
  readonly ownLine?: { readonly start: number; readonly end: number };
}

export interface NamedBindings {
  readonly open: number;
  /** Past its closing brace. */
  readonly end: number;
  readonly names: readonly ImportedName[];
  /** A name cannot be placed among others a comment stands between: it would be read into the comment, or part them from it. */
  readonly holdsComment: boolean;
}

/** An import that binds names of a module. An import played for its effect binds none and is not one. */
export interface WrittenImport {
  readonly start: number;
  /** Where a line written before it goes: above the comment that excuses or configures its line, which must stay on it. */
  readonly startWithItsDirective: number;
  /** Before the semicolon a file without semicolons writes on the next line, to guard that line: it belongs there. */
  readonly end: number;
  /** Past the comment that ends its line, when that comment closes on the line and nothing follows it there. */
  readonly lineEnd: number;
  /** Whether nothing but comments follows it on its line: code, or words still being typed, may stand there. */
  readonly endsItsLine: boolean;
  readonly specifier: string;
  readonly specifierEnd: number;
  readonly typeOnly: boolean;
  readonly defaultBinding?: { readonly name: string; readonly end: number };
  readonly namespaceBinding?: string;
  readonly named?: NamedBindings;
}

export interface ImportsOfAFile {
  readonly imports: readonly WrittenImport[];
  /** `import orders = require('./orders')`: a name bound, by no import a new name could join. */
  readonly namesBoundByRequire: readonly string[];
  /** How the file writes its imports, those played for their effect too. */
  readonly style: { readonly quote: string; readonly semicolon: string };
  /** Where the first import of a file goes: under what must stay first, and whether a blank line already parts it from the code. */
  readonly opening: { readonly at: number; readonly followedByBlankLine: boolean };
}

/**
 * Read by the parser of TypeScript, never by patterns over the text: what stands in a comment, a string, a template or a
 * regular expression is known, not guessed, and a file an assistant writes in is someone's code.
 */
export function importsOf(source: string): ImportsOfAFile {
  const typescript = loadedTypeScript();
  const file = parsedWithoutBrokenImports(typescript, source);
  const declarations = file.statements.filter(typescript.isImportDeclaration);
  const ends = declarations.map((declaration) => endOf(file.text, declaration, (declaration.attributes ?? declaration.moduleSpecifier).end));
  return {
    imports: declarations.flatMap((declaration, index) => writtenImport(typescript, declaration, file, { end: ends[index]!.end, source })),
    namesBoundByRequire: file.statements.flatMap((statement) => (typescript.isImportEqualsDeclaration(statement) ? [statement.name.text] : [])),
    style: {
      quote: declarations.some((declaration) => file.text[declaration.moduleSpecifier.getStart(file)] === '"') ? '"' : "'",
      semicolon: ends.length === 0 || ends.some((written) => written.withSemicolon) ? ';' : '',
    },
    opening: openingOf(typescript, file, source),
  };
}

const TYPED_IMPORTS_READ_AT_MOST = 20;

type ImportBeingRead = ts.ImportDeclaration | ts.ImportEqualsDeclaration;

// An import still being typed is set aside, and may have taken the import under it for its own names: its first line
// is blanked, offsets and lines kept, and the file read again, until every import left is one written whole.
function parsedWithoutBrokenImports(typescript: TypeScript, source: string): ts.SourceFile {
  let text = source;
  for (let read = 0; ; read += 1) {
    const file = parsed(typescript, text);
    const broken = read < TYPED_IMPORTS_READ_AT_MOST ? file.statements.filter((statement) => isAnImport(typescript, statement)).find((statement) => !isWrittenWhole(typescript, file, statement)) : undefined;
    if (broken === undefined) return file;
    const start = broken.getStart(file);
    const end = endOfItsFirstLine(typescript, text, start);
    text = text.slice(0, start) + text.slice(start, end).replace(/[^\r\n]/g, ' ') + text.slice(end);
  }
}

function parsed(typescript: TypeScript, text: string): ts.SourceFile {
  return typescript.createSourceFile('source.ts', text, typescript.ScriptTarget.Latest, false, typescript.ScriptKind.TS);
}

function isAnImport(typescript: TypeScript, statement: ts.Statement): statement is ImportBeingRead {
  return typescript.isImportDeclaration(statement) || typescript.isImportEqualsDeclaration(statement);
}

/**
 * Asked of the import alone, read as a file of its own: in the file, the parser charges an error to the statement it
 * was finishing or to the next one, the intact import beside a stray character as well as the one under an import not
 * finished. Alone, an import written whole reads without an error, and one still being typed never does.
 */
function isWrittenWhole(typescript: TypeScript, file: ts.SourceFile, statement: ImportBeingRead): boolean {
  // The parser takes any expression for a module, without an error: `from ${` is none.
  if (typescript.isImportDeclaration(statement) && !typescript.isStringLiteral(statement.moduleSpecifier)) return false;
  const alone = parsed(typescript, file.text.slice(statement.getStart(file), statement.end));
  return parseErrorsOf(alone) === 0 && alone.statements.length === 1 && alone.statements[0]!.kind === statement.kind;
}

// The errors of the parser are not part of what TypeScript publishes, and no published reading of them comes without
// the whole program of the project: they are counted where the parser leaves them.
function parseErrorsOf(file: ts.SourceFile): number {
  return (file as unknown as { readonly parseDiagnostics?: readonly unknown[] }).parseDiagnostics?.length ?? 0;
}

// Its first line, a stray brace after it included, which would take the imports under it into a block. It stops at an
// import written after it on that line, and goes on to the end of a comment opened on it, what is left of that comment
// being read as code otherwise. Only comments are followed below the line: past a `${…}`, a regular expression or a
// tag, a scanner without the parser takes the next backtick for a template that runs to the end of the file.
function endOfItsFirstLine(typescript: TypeScript, text: string, start: number): number {
  const lineEnd = start + /\r?\n|$/.exec(text.slice(start))!.index;
  const scanner = typescript.createScanner(typescript.ScriptTarget.Latest, false, typescript.LanguageVariant.Standard, text.slice(start));
  let end = lineEnd;
  for (let token = scanner.scan(), first = true; token !== typescript.SyntaxKind.EndOfFileToken && start + scanner.getTokenStart() < lineEnd; token = scanner.scan(), first = false) {
    if (token === typescript.SyntaxKind.ImportKeyword && !first) return start + scanner.getTokenStart();
    if (token === typescript.SyntaxKind.MultiLineCommentTrivia) end = Math.max(end, start + scanner.getTokenEnd());
  }
  return end;
}

// Where its line ends is read in the source as its author wrote it: in the text the parser read, an import still being
// typed after it on its line is blanked, and would pass for the end of the line.
function writtenImport(typescript: TypeScript, declaration: ts.ImportDeclaration, file: ts.SourceFile, { end, source }: { readonly end: number; readonly source: string }): WrittenImport[] {
  const clause = declaration.importClause;
  const specifier = declaration.moduleSpecifier;
  if (clause === undefined || !typescript.isStringLiteral(specifier)) return [];
  const bindings = clause.namedBindings;
  return [
    {
      start: declaration.getStart(file),
      startWithItsDirective: startWithItsDirective(typescript, file, declaration),
      end,
      lineEnd: endOfItsLine(typescript, source, end),
      endsItsLine: endsItsLine(typescript, source, end),
      specifier: specifier.text,
      specifierEnd: specifier.end,
      typeOnly: clause.isTypeOnly,
      ...(clause.name === undefined ? {} : { defaultBinding: { name: clause.name.text, end: clause.name.end } }),
      ...(bindings !== undefined && typescript.isNamespaceImport(bindings) ? { namespaceBinding: bindings.name.text } : {}),
      ...(bindings !== undefined && typescript.isNamedImports(bindings) ? { named: namedBindings(typescript, bindings, file) } : {}),
    },
  ];
}

// A semicolon that opens a line guards that line, in a file that ends no statement with one: it is not the statement's.
function endOf(text: string, statement: ts.Statement, lastWord: number): { readonly end: number; readonly withSemicolon: boolean } {
  const withSemicolon = text[statement.end - 1] === ';' && !/\n[ \t]*$/.test(text.slice(lastWord, statement.end - 1));
  return { end: withSemicolon ? statement.end : lastWord, withSemicolon };
}

function namedBindings(typescript: TypeScript, bindings: ts.NamedImports, file: ts.SourceFile): NamedBindings {
  const open = bindings.getStart(file);
  const commas = commasIn(typescript, file.text, open, bindings.end);
  return {
    open,
    end: bindings.end,
    names: bindings.elements.map((element, index) => {
      const commaAfter = commas.find((comma) => comma >= element.end && comma < (bindings.elements[index + 1]?.getStart(file) ?? bindings.end));
      const ownLine = ownLineOf(typescript, file.text, { start: element.getStart(file), end: element.end, commaAfter }, { open, end: bindings.end });
      return {
        importedName: (element.propertyName ?? element.name).text,
        localName: element.name.text,
        typeOnly: element.isTypeOnly,
        start: element.getStart(file),
        end: element.end,
        ...(commaAfter === undefined ? {} : { commaAfter }),
        ...(ownLine === undefined ? {} : { ownLine }),
      };
    }),
    holdsComment: holdsComment(typescript, file.text.slice(open, bindings.end)),
  };
}

/**
 * The line of a name, its line break included, when it holds the name whole: the name, its comma when it has one,
 * comments opened and closed there. A brace of the import, another name, a comment that goes on below, or a comma
 * written on another line, which would stay behind, make it no line of its own.
 */
function ownLineOf(typescript: TypeScript, text: string, name: { start: number; end: number; commaAfter: number | undefined }, braces: { open: number; end: number }): { start: number; end: number } | undefined {
  const start = text.lastIndexOf('\n', name.start) + 1;
  const lineBreak = /\r?\n/.exec(text.slice(name.end));
  if (lineBreak === null || start <= braces.open) return undefined;
  const end = name.end + lineBreak.index;
  if (end >= braces.end - 1) return undefined;
  const scanner = typescript.createScanner(typescript.ScriptTarget.Latest, false, typescript.LanguageVariant.Standard, text.slice(start, braces.end));
  let commas = 0;
  for (let token = scanner.scan(); start + scanner.getTokenStart() < end; token = scanner.scan()) {
    const at = start + scanner.getTokenStart();
    const within = at >= name.start && at < name.end;
    const trivia = token === typescript.SyntaxKind.WhitespaceTrivia || token === typescript.SyntaxKind.SingleLineCommentTrivia || token === typescript.SyntaxKind.MultiLineCommentTrivia;
    if (token === typescript.SyntaxKind.CommaToken && !within) commas += 1;
    else if (!within && !trivia) return undefined;
    if (start + scanner.getTokenEnd() > end) return undefined;
  }
  return commas === (name.commaAfter === undefined ? 0 : 1) ? { start, end: end + lineBreak[0].length } : undefined;
}

function commasIn(typescript: TypeScript, text: string, from: number, to: number): number[] {
  const scanner = typescript.createScanner(typescript.ScriptTarget.Latest, true, typescript.LanguageVariant.Standard, text.slice(from, to));
  const commas: number[] = [];
  for (let token = scanner.scan(); token !== typescript.SyntaxKind.EndOfFileToken; token = scanner.scan()) {
    if (token === typescript.SyntaxKind.CommaToken) commas.push(from + scanner.getTokenStart());
  }
  return commas;
}

// `@ts-expect-error` and `@ts-ignore` excuse the line under them, a linter or a formatter is told the same way: parted
// from its import by a line written between them, such a comment excuses the wrong line and the file no longer compiles.
const EXCUSES_THE_NEXT_LINE = /^(?:\/\/\/?|\/\*)\s*(?:@ts-expect-error|@ts-ignore|eslint-disable-next-line|prettier-ignore|biome-ignore|deno-lint-ignore)(?![\w-])/;

/** Above every such comment stacked on the lines right over the import, from the start of the first one's line. */
function startWithItsDirective(typescript: TypeScript, file: ts.SourceFile, declaration: ts.ImportDeclaration): number {
  const text = file.text;
  const ofTheImport = declaration.getStart(file);
  let start = ofTheImport;
  for (const comment of [...(typescript.getLeadingCommentRanges(text, declaration.pos) ?? [])].reverse()) {
    if (!EXCUSES_THE_NEXT_LINE.test(text.slice(comment.pos, comment.end)) || !/^\r?\n[ \t]*$/.test(text.slice(comment.end, start))) break;
    start = comment.pos;
  }
  if (start === ofTheImport) return start;
  while (text[start - 1] === ' ' || text[start - 1] === '\t') start -= 1;
  return start;
}

function holdsComment(typescript: TypeScript, written: string): boolean {
  const scanner = typescript.createScanner(typescript.ScriptTarget.Latest, false, typescript.LanguageVariant.Standard, written);
  for (let token = scanner.scan(); token !== typescript.SyntaxKind.EndOfFileToken; token = scanner.scan()) {
    if (token === typescript.SyntaxKind.SingleLineCommentTrivia || token === typescript.SyntaxKind.MultiLineCommentTrivia) return true;
  }
  return false;
}

// A comment that goes on below the line belongs to what follows it: only comments closed on the line end it.
function endOfItsLine(typescript: TypeScript, text: string, end: number): number {
  const comments = typescript.getTrailingCommentRanges(text, end) ?? [];
  const closedOnTheLine = comments.every((comment) => !/[\r\n]/.test(text.slice(comment.pos, comment.end)));
  const afterComments = comments.at(-1)?.end ?? end;
  const trailingSpace = /^[ \t]*(?=\r?\n|$)/.exec(text.slice(afterComments));
  return closedOnTheLine && trailingSpace !== null ? afterComments + trailingSpace[0].length : end;
}

function endsItsLine(typescript: TypeScript, text: string, end: number): boolean {
  const afterComments = (typescript.getTrailingCommentRanges(text, end) ?? []).at(-1)?.end ?? end;
  return /^[ \t]*(?:\r?\n|$)/.test(text.slice(afterComments));
}

const BYTE_ORDER_MARK = '\uFEFF';
// The two comments the compiler reads only at the top of a file. `@ts-expect-error` and `@ts-ignore` excuse the line
// under them and stay on it.
const READ_AT_THE_TOP_ONLY = /^(?:\/\/\s*@ts-(?:nocheck|check)\b|\/\/\/\s*<)/;

// What must stay first in a file: the line naming its interpreter, the comments that head it (one the compiler reads at
// the top only, or one a blank line parts from the code), the directives of the language and the imports played for
// their effect, whose order of evaluation an import above them would change.
function openingOf(typescript: TypeScript, file: ts.SourceFile, source: string): ImportsOfAFile['opening'] {
  const text = source;
  const afterTheMark = text.startsWith(BYTE_ORDER_MARK) ? 1 : 0;
  let at = afterTheMark + (typescript.getShebang(text.slice(afterTheMark))?.length ?? 0);
  for (const comment of typescript.getLeadingCommentRanges(text, at) ?? []) {
    if (READ_AT_THE_TOP_ONLY.test(text.slice(comment.pos, comment.end)) || isFollowedByBlankLine(text, comment.end)) at = comment.end;
  }
  for (const statement of file.statements) {
    const languageDirective = typescript.isExpressionStatement(statement) && typescript.isStringLiteral(statement.expression);
    const playedForItsEffect = typescript.isImportDeclaration(statement) && statement.importClause === undefined;
    if (!languageDirective && !playedForItsEffect) break;
    const lastWord = typescript.isImportDeclaration(statement) ? (statement.attributes ?? statement.moduleSpecifier).end : (statement as ts.ExpressionStatement).expression.end;
    at = endOfItsLine(typescript, text, endOf(text, statement, lastWord).end);
  }
  return { at, followedByBlankLine: isFollowedByBlankLine(text, at) };
}

function isFollowedByBlankLine(text: string, position: number): boolean {
  return /^[ \t]*\r?\n[ \t]*\r?\n/.test(text.slice(position));
}
