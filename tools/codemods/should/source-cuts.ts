import ts from 'typescript';

export interface Cut {
  readonly from: number;
  readonly to: number;
  readonly replacement?: string;
}

export function parsed(source: string, fileName: string): ts.SourceFile {
  return ts.createSourceFile(fileName, source, ts.ScriptTarget.Latest, true);
}

// From the end: a cut made earlier in the text would move what follows it.
export function cutting(source: string, cuts: readonly Cut[]): string {
  return [...cuts].sort((first, second) => second.from - first.from).reduce((text, cut) => text.slice(0, cut.from) + (cut.replacement ?? '') + text.slice(cut.to), source);
}

export function identifiersOf(node: ts.Node): string[] {
  return ts.isIdentifier(node) ? [node.text] : node.getChildren().flatMap(identifiersOf);
}

// Only a name a rule took out of the code: an import that was unread before is no business of a rule.
export function importsNoLongerRead(file: ts.SourceFile, named: ReadonlySet<string>): Cut[] {
  const readOutsideImports = new Set(file.statements.filter((statement) => !ts.isImportDeclaration(statement)).flatMap(identifiersOf));
  const unread = (specifier: ts.ImportSpecifier): boolean => named.has(specifier.name.text) && !readOutsideImports.has(specifier.name.text);
  return file.statements.filter(ts.isImportDeclaration).flatMap((declaration) => {
    const names = declaration.importClause?.namedBindings;
    return names !== undefined && ts.isNamedImports(names) ? specifiersRemoved(declaration, new Set(names.elements.filter(unread))) : [];
  });
}

// Each specifier is cut with what separates it from the next one, so the layout and the comments of the others stay.
export function specifiersRemoved(declaration: ts.ImportDeclaration, removed: ReadonlySet<ts.ImportSpecifier>): Cut[] {
  const names = declaration.importClause!.namedBindings as ts.NamedImports;
  const elements = names.elements;
  if (removed.size === 0) return [];
  if (elements.every((specifier) => removed.has(specifier))) return wholeNamedImportsRemoved(declaration, names);
  const lastKept = Math.max(...elements.map((specifier, index) => (removed.has(specifier) ? -1 : index)));
  const beforeTheLastKept = elements
    .slice(0, lastKept)
    .flatMap((specifier, index) => (removed.has(specifier) ? [{ from: specifier.getStart(), to: elements[index + 1]!.getStart() }] : []));
  const afterTheLastKept = lastKept === elements.length - 1 ? [] : [{ from: elements[lastKept]!.getEnd(), to: elements.at(-1)!.getEnd() }];
  return [...beforeTheLastKept, ...afterTheLastKept];
}

function wholeNamedImportsRemoved(declaration: ts.ImportDeclaration, names: ts.NamedImports): Cut[] {
  const defaultName = declaration.importClause?.name;
  if (defaultName !== undefined) return [{ from: defaultName.getEnd(), to: names.getEnd() }];
  return [{ from: declaration.getStart(), to: endOfLineAfter(declaration.getSourceFile().text, declaration.getEnd()) }];
}

function endOfLineAfter(text: string, position: number): number {
  return text[position] === '\n' ? position + 1 : position;
}
