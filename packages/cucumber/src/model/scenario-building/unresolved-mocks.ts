import { isSemanticDeclaration, type OpDependency, type StepDeclaration } from '../../analysis/declarations/step-declarations';
import type { SystemResolver } from './system-resolver';

export interface UnresolvedMock {
  readonly file: string;
  readonly line: number;
  readonly expression: string;
}

type MockingDeclaration = StepDeclaration & { readonly deps: readonly OpDependency[] };

export function countedMocksOf(declaration: MockingDeclaration, resolver: SystemResolver): readonly OpDependency[] {
  if (!mustResolve(declaration)) return declaration.deps;
  return declaration.deps.filter(({ op }) => resolver.isDeclared(op));
}

export function unresolvedMocksOf(declarations: readonly StepDeclaration[], resolver: SystemResolver): readonly UnresolvedMock[] {
  return declarations
    .filter(mocks)
    .filter(mustResolve)
    .flatMap(({ file, line, deps }) => deps.filter(({ op }) => !resolver.isDeclared(op)).map(({ op }) => ({ file, line, expression: op })));
}

export function mocks(declaration: StepDeclaration): declaration is MockingDeclaration {
  return declaration.deps !== undefined;
}

// A plain step keeps its mocks under their name, as a former body does: its systems are often not declared yet.
function mustResolve(declaration: StepDeclaration): boolean {
  return isSemanticDeclaration(declaration);
}
