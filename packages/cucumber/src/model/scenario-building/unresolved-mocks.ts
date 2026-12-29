import { isSemanticDeclaration } from '../../analysis/declarations/step-declarations';
import type { ResolvedDeclaration, ResolvedDependency } from './resolved-declaration';
import type { SystemResolver } from './system-resolver';

export interface UnresolvedMock {
  readonly file: string;
  readonly line: number;
  readonly expression: string;
}

type MockingDeclaration = ResolvedDeclaration & { readonly deps: readonly ResolvedDependency[] };

export function countedMocksOf(declaration: MockingDeclaration, resolver: SystemResolver): readonly ResolvedDependency[] {
  if (!mustResolve(declaration)) return declaration.deps;
  return declaration.deps.filter(({ op }) => resolver.targetOf(op).isDeclared);
}

export function unresolvedMocksOf(declarations: readonly ResolvedDeclaration[], resolver: SystemResolver): readonly UnresolvedMock[] {
  return declarations
    .filter(mocks)
    .filter(mustResolve)
    .flatMap(({ file, line, deps }) =>
      deps.flatMap(({ op }) => (typeof op !== 'string' || resolver.targetOf(op).isDeclared ? [] : [{ file, line, expression: op }])),
    );
}

export function mocks(declaration: ResolvedDeclaration): declaration is MockingDeclaration {
  return declaration.deps !== undefined;
}

// A plain step keeps its mocks under their name, as a former body does: its systems are often not declared yet.
function mustResolve(declaration: ResolvedDeclaration): boolean {
  return isSemanticDeclaration(declaration);
}
