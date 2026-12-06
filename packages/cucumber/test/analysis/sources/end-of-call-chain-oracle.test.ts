import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import { endOfCallChain } from '../../../src/analysis/sources/source-text';

const REPOSITORY = path.resolve(__dirname, '../../../../..');
const PROJECTS = ['apps', 'examples'];

function stepFiles(directory: string, inSteps = false): string[] {
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    if (entry.name === 'node_modules' || entry.name === 'dist' || entry.name.startsWith('.')) return [];
    const full = path.join(directory, entry.name);
    if (entry.isDirectory()) return stepFiles(full, inSteps || entry.name === 'steps');
    return inSteps && entry.name.endsWith('.ts') ? [full] : [];
  });
}

function stepRoot(expression: ts.Expression): string | undefined {
  if (ts.isIdentifier(expression)) return expression.text;
  if (ts.isPropertyAccessExpression(expression)) return stepRoot(expression.expression);
  if (ts.isCallExpression(expression)) return stepRoot(expression.expression);
  if (ts.isNonNullExpression(expression)) return stepRoot(expression.expression);
  return undefined;
}

// The first call of the chain, `Given.Fact(` in `Given.Fact(…).applyIn(…)`: the parenthesis the analysis starts from.
function firstCallOf(chain: ts.CallExpression): ts.CallExpression {
  let call = chain;
  for (;;) {
    let inner: ts.Expression = call.expression;
    while (ts.isPropertyAccessExpression(inner) || ts.isNonNullExpression(inner)) inner = inner.expression;
    if (!ts.isCallExpression(inner)) return call;
    call = inner;
  }
}

interface StepChain {
  readonly line: number;
  readonly opening: number;
  readonly end: number;
}

// Each statement that is a step declaration, its chained calls included, with where the compiler says it ends.
function stepChainsOf(file: string, text: string): StepChain[] {
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const chains: StepChain[] = [];
  const visit = (node: ts.Node): void => {
    if (ts.isExpressionStatement(node) && ts.isCallExpression(node.expression) && ['Given', 'When', 'Then'].includes(stepRoot(node.expression) ?? '')) {
      const first = firstCallOf(node.expression);
      const opening = text.indexOf('(', first.expression.getEnd());
      chains.push({ line: source.getLineAndCharacterOfPosition(opening).line + 1, opening, end: node.expression.getEnd() });
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return chains;
}

describe('the end of a call chain, against the compiler', () => {
  const files = PROJECTS.flatMap((project) => stepFiles(path.join(REPOSITORY, project)));

  const judged = files.map((file) => {
    const text = fs.readFileSync(file, 'utf8');
    return { file, text, chains: stepChainsOf(file, text) };
  });

  it('judges the step declarations of every project of the repository', () => {
    expect(judged.reduce((count, { chains }) => count + chains.length, 0)).toBeGreaterThan(500);
  });

  it('ends every step declaration of the repository where the TypeScript compiler ends it', () => {
    const misread = judged.flatMap(({ file, text, chains }) =>
      chains.filter((chain) => endOfCallChain(text, chain.opening) !== chain.end).map((chain) => `${path.relative(REPOSITORY, file)}:${chain.line}`),
    );

    expect(misread).toEqual([]);
  });
});
