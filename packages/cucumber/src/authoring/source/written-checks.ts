import type ts from 'typescript';
import { loadedTypeScript, type TypeScript } from './typescript-of-the-project';

/** A check of a definition: the phrase of its definition, its verb, and the place it reads, each as written. */
export interface WrittenCheck {
  readonly phrase: string;
  readonly verb: string;
  readonly observes: string;
}

/**
 * The source with the verb of that check changed, the rest of the file as its author wrote it; `undefined` when the
 * check is not found once and only once, so that nothing is written on a guess. The definition is found by its phrase,
 * never by where it stood: the file may have been written since it was read. Read by the parser of TypeScript: the
 * same words in a comment or in a phrase are no check.
 */
export function withCheckVerb(source: string, check: WrittenCheck, verb: string): string | undefined {
  const typescript = loadedTypeScript();
  const file = typescript.createSourceFile('definitions.ts', source, typescript.ScriptTarget.Latest, true);
  const checks = callsIn(typescript, file).filter((call) => isTheCheck(typescript, file, call, check));
  if (checks.length !== 1 || definitionsOf(typescript, file, check.phrase) !== 1) return undefined;
  const [written] = checks;
  if (written!.arguments.some((argument) => holdsOverAWindow(typescript, argument))) return undefined;
  const name = (written!.expression as ts.PropertyAccessExpression).name;
  return `${source.slice(0, name.getStart(file))}${verb}${source.slice(name.end)}`;
}

function callsIn(typescript: TypeScript, file: ts.SourceFile): ts.CallExpression[] {
  const found: ts.CallExpression[] = [];
  const visit = (node: ts.Node): void => {
    if (typescript.isCallExpression(node)) found.push(node);
    typescript.forEachChild(node, visit);
  };
  visit(file);
  return found;
}

function isTheCheck(typescript: TypeScript, file: ts.SourceFile, call: ts.CallExpression, check: WrittenCheck): boolean {
  if (!typescript.isPropertyAccessExpression(call.expression) || call.expression.name.text !== check.verb) return false;
  return call.arguments[0]?.getText(file) === check.observes && phraseOfTheChain(typescript, call.expression.expression) === check.phrase;
}

/** The phrase a chain of checks hangs from: the first argument of the call at its root, `Then.Fact('…')`. */
function phraseOfTheChain(typescript: TypeScript, chain: ts.Expression): string | undefined {
  let link = chain;
  while (typescript.isCallExpression(link) && typescript.isPropertyAccessExpression(link.expression) && typescript.isCallExpression(link.expression.expression)) link = link.expression.expression;
  const head = typescript.isCallExpression(link) ? link.arguments[0] : undefined;
  return head !== undefined && typescript.isStringLiteralLike(head) ? head.text : undefined;
}

function definitionsOf(typescript: TypeScript, file: ts.SourceFile, phrase: string): number {
  return callsIn(typescript, file).filter((call) => {
    const [head] = call.arguments;
    return typescript.isPropertyAccessExpression(call.expression) && call.expression.name.text === 'Fact' && head !== undefined && typescript.isStringLiteralLike(head) && head.text === phrase;
  }).length;
}

// A change is given time by `within`: held over a window, the check written would be refused when the steps load.
function holdsOverAWindow(typescript: TypeScript, argument: ts.Expression): boolean {
  return typescript.isCallExpression(argument) && typescript.isIdentifier(argument.expression) && argument.expression.text === 'throughout';
}
