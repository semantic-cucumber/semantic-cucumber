import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

import ts from 'typescript';

// The declaration bundler drops `export type`: a class kept from a project would be declared as a value it can build.

function exportSpecifiers(file: ts.SourceFile): { specifier: ts.ExportSpecifier; typeOnly: boolean }[] {
  return file.statements.flatMap((statement) => {
    if (!ts.isExportDeclaration(statement) || statement.exportClause === undefined || !ts.isNamedExports(statement.exportClause)) return [];
    return statement.exportClause.elements.map((specifier) => ({ specifier, typeOnly: statement.isTypeOnly || specifier.isTypeOnly }));
  });
}

const parsed = (source: string): ts.SourceFile => ts.createSourceFile('entry.ts', source, ts.ScriptTarget.Latest, true);

export function typeOnlyExports(entrySource: string): Set<string> {
  const specifiers = exportSpecifiers(parsed(entrySource));
  const named = (typeOnly: boolean) => specifiers.filter((entry) => entry.typeOnly === typeOnly).map((entry) => entry.specifier.name.text);
  const values = new Set(named(false));
  return new Set(named(true).filter((name) => !values.has(name)));
}

export function markTypeOnly(declaration: string, names: ReadonlySet<string>): string {
  const unmarked = exportSpecifiers(parsed(declaration)).filter(({ specifier, typeOnly }) => !typeOnly && names.has(specifier.name.text));
  return unmarked
    .map(({ specifier }) => specifier.getStart())
    .sort((left, right) => right - left)
    .reduce((text, start) => `${text.slice(0, start)}type ${text.slice(start)}`, declaration);
}

function markDeclarationsOf(entry: string): void {
  const names = typeOnlyExports(fs.readFileSync(entry, 'utf8'));
  for (const extension of ['.d.ts', '.d.cts']) {
    const declaration = path.join('dist', path.basename(entry, '.ts') + extension);
    fs.writeFileSync(declaration, markTypeOnly(fs.readFileSync(declaration, 'utf8'), names));
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) process.argv.slice(2).forEach(markDeclarationsOf);
