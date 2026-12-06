import ts from 'typescript';
import { ratchetProblems, type SizeBaseline } from './size-ratchet';

export interface MeasuredFunction {
  /** `file › name`, a function inside another named by both: `file › outer.inner`. */
  readonly key: string;
  readonly file: string;
  readonly line: number;
  readonly lines: number;
}

export function measureFunctions(file: string, text: string): MeasuredFunction[] {
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, file.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const measured: MeasuredFunction[] = [];
  const taken = new Map<string, number>();
  const lineOf = (position: number): number => source.getLineAndCharacterOfPosition(position).line + 1;

  const visit = (node: ts.Node, owners: readonly string[]): void => {
    const name = nameOf(node);
    if (name === undefined) {
      ts.forEachChild(node, (child) => visit(child, owners));
      return;
    }
    const path = [...owners, name];
    if (isMeasured(node)) {
      const qualified = path.join('.');
      const seen = (taken.get(qualified) ?? 0) + 1;
      taken.set(qualified, seen);
      const line = lineOf(node.getStart(source));
      measured.push({ key: `${file} › ${seen === 1 ? qualified : `${qualified}#${seen}`}`, file, line, lines: lineOf(node.end) - line + 1 });
    }
    ts.forEachChild(node, (child) => visit(child, path));
  };

  visit(source, []);
  return measured;
}

export function functionSizeProblems(measured: readonly MeasuredFunction[], baseline: SizeBaseline, threshold: number): string[] {
  return ratchetProblems(
    measured.map((each) => ({ key: each.key, where: `${each.file}:${each.line}  ${each.key.slice(each.key.indexOf(' › ') + 3)}`, lines: each.lines })),
    baseline,
    { threshold, remedy: 'cut it in smaller functions' },
  );
}

function isMeasured(node: ts.Node): boolean {
  return (
    ts.isFunctionDeclaration(node) ||
    ts.isMethodDeclaration(node) ||
    ts.isConstructorDeclaration(node) ||
    ts.isGetAccessorDeclaration(node) ||
    ts.isSetAccessorDeclaration(node) ||
    ((ts.isVariableDeclaration(node) || ts.isPropertyAssignment(node) || ts.isPropertyDeclaration(node)) && node.initializer !== undefined && isFunctionValue(node.initializer))
  );
}

function isFunctionValue(node: ts.Expression): boolean {
  return ts.isArrowFunction(node) || ts.isFunctionExpression(node);
}

function nameOf(node: ts.Node): string | undefined {
  if (ts.isConstructorDeclaration(node)) return 'constructor';
  if (ts.isClassDeclaration(node) || isMeasured(node)) {
    const name = (node as ts.NamedDeclaration).name;
    return name !== undefined && (ts.isIdentifier(name) || ts.isStringLiteral(name) || ts.isPrivateIdentifier(name)) ? name.text : undefined;
  }
  return undefined;
}
