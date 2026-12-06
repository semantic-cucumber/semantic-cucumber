import ts from 'typescript';

export interface AssertionReference {
  readonly reference: ts.Expression;
  readonly method?: string;
  readonly call?: ts.CallExpression;
}

export function assertionReferencesOf(file: ts.SourceFile, checker: ts.TypeChecker): AssertionReference[] {
  const names = new Set(['Asserts', ...assertsImportsOf(file, checker).map(({ specifier }) => specifier.name.text)]);
  return file.statements
    .filter((statement) => !ts.isImportDeclaration(statement))
    .flatMap((statement) => identifiersNamed(statement, names))
    .filter((identifier) => isTheLibraryAsserts(identifier, checker))
    .map((identifier) => referenceAt(ts.isPropertyAccessExpression(identifier.parent) && identifier.parent.name === identifier ? identifier.parent : identifier));
}

export interface AssertsImport {
  readonly declaration: ts.ImportDeclaration;
  readonly specifier: ts.ImportSpecifier;
}

export function assertsImportsOf(file: ts.SourceFile, checker: ts.TypeChecker): AssertsImport[] {
  return file.statements.filter(ts.isImportDeclaration).flatMap((declaration) => {
    const names = declaration.importClause?.namedBindings;
    if (names === undefined || !ts.isNamedImports(names)) return [];
    return names.elements.filter((specifier) => !specifier.isTypeOnly && isTheLibraryAsserts(specifier.name, checker)).map((specifier) => ({ declaration, specifier }));
  });
}

function identifiersNamed(node: ts.Node, names: ReadonlySet<string>): ts.Identifier[] {
  if (ts.isIdentifier(node)) return names.has(node.text) ? [node] : [];
  return node.getChildren().flatMap((child) => identifiersNamed(child, names));
}

// Declared in another file, as the library declares it: an object of the same name written in the steps is the author's.
function isTheLibraryAsserts(identifier: ts.Identifier, checker: ts.TypeChecker): boolean {
  const symbol = checker.getSymbolAtLocation(identifier);
  if (symbol === undefined) return false;
  const target = symbol.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(symbol) : symbol;
  const declarations = target.declarations ?? [];
  return target.name === 'Asserts' && declarations.length > 0 && declarations.every((declaration) => declaration.getSourceFile() !== identifier.getSourceFile());
}

function referenceAt(reference: ts.Expression): AssertionReference {
  const member = reference.parent;
  if (!ts.isPropertyAccessExpression(member) || member.expression !== reference) return { reference };
  const call = member.parent;
  const isCalled = ts.isCallExpression(call) && call.expression === member;
  return { reference, method: member.name.text, call: isCalled ? call : undefined };
}
