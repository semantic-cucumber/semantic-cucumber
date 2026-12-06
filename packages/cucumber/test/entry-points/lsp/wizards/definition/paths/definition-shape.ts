import ts from 'typescript';

/** A check of the chain, as the code calls it: `.not.requested(inventory, immediately())`. */
export interface ChainedCall {
  readonly method: string;
  readonly negated: boolean;
  /** The arguments that are not callbacks, as written, spaces left out. */
  readonly values: readonly string[];
  /** The parameters of each callback argument, as written. */
  readonly callbacks: readonly (readonly string[])[];
}

/** A definition as its structure reads, whatever its layout: what is compared, never the text. */
export interface DefinitionShape {
  /** `Then.Fact`, `Given.Fact`… */
  readonly builder: string;
  readonly pattern?: string;
  /** The other arguments of the builder: a phrase of scope, a callback. */
  readonly builderValues: readonly string[];
  readonly builderCallbacks: readonly (readonly string[])[];
  readonly chain: readonly ChainedCall[];
}

/** The shape of the first statement of the code that calls a builder of a keyword; none when the code reads otherwise. */
export function shapeOf(code: string): DefinitionShape | undefined {
  const source = ts.createSourceFile('definition.ts', code, ts.ScriptTarget.Latest, true);
  const statement = source.statements.find((candidate) => ts.isExpressionStatement(candidate) && /^\s*(Given|When|Then)\./.test(candidate.getText(source)));
  if (statement === undefined || !ts.isExpressionStatement(statement)) return undefined;
  const calls = callsOf(statement.expression, source);
  const [first, ...chain] = calls;
  if (first === undefined) return undefined;
  const [pattern, ...rest] = first.arguments;
  const patternText = pattern !== undefined && ts.isStringLiteralLike(pattern) ? pattern.text : undefined;
  const others = patternText === undefined ? first.arguments : rest;
  return {
    builder: first.callee,
    ...(patternText === undefined ? {} : { pattern: patternText }),
    builderValues: others.filter((argument) => !isCallback(argument)).map((argument) => compact(argument.getText(source))),
    builderCallbacks: others.filter(isCallback).map((argument) => parametersOf(argument, source)),
    chain: chain.map((call) => ({
      method: call.callee.replace(/^not\./, ''),
      negated: call.callee.startsWith('not.'),
      values: call.arguments.filter((argument) => !isCallback(argument)).map((argument) => compact(argument.getText(source))),
      callbacks: call.arguments.filter(isCallback).map((argument) => parametersOf(argument, source)),
    })),
  };
}

interface Call {
  readonly callee: string;
  readonly arguments: readonly ts.Expression[];
}

/** The calls of a chain, the first one first: `Then.Fact(…).not.sent(…)` is `Then.Fact` then `not.sent`. */
function callsOf(expression: ts.Expression, source: ts.SourceFile): Call[] {
  if (!ts.isCallExpression(expression)) return [];
  const callee = expression.expression;
  if (ts.isPropertyAccessExpression(callee)) {
    const receiver = callee.expression;
    const negated = ts.isPropertyAccessExpression(receiver) && receiver.name.text === 'not' && ts.isCallExpression(receiver.expression);
    const before = negated ? (receiver as ts.PropertyAccessExpression).expression : receiver;
    if (ts.isCallExpression(before))
      return [
        ...callsOf(before, source),
        {
          callee: `${negated ? 'not.' : ''}${callee.name.text}`,
          arguments: [...expression.arguments],
        },
      ];
  }
  return [
    {
      callee: compact(callee.getText(source)),
      arguments: [...expression.arguments],
    },
  ];
}

function isCallback(argument: ts.Expression): argument is ts.ArrowFunction | ts.FunctionExpression {
  return ts.isArrowFunction(argument) || ts.isFunctionExpression(argument);
}

function parametersOf(argument: ts.Expression, source: ts.SourceFile): string[] {
  if (!isCallback(argument)) return [];
  return argument.parameters.filter((parameter) => parameter.name.getText(source) !== 'this').map((parameter) => compact(parameter.name.getText(source)));
}

function compact(text: string): string {
  return text.replace(/\s+/g, '').replace(/,([)\]}])/g, '$1');
}

/** The names a file imports, by the module they come from. */
export function importsOf(code: string): Map<string, Set<string>> {
  const source = ts.createSourceFile('imports.ts', code, ts.ScriptTarget.Latest, true);
  const imports = new Map<string, Set<string>>();
  for (const statement of source.statements) {
    if (!ts.isImportDeclaration(statement) || !ts.isStringLiteral(statement.moduleSpecifier)) continue;
    const module = statement.moduleSpecifier.text;
    const names = imports.get(module) ?? new Set<string>();
    const clause = statement.importClause;
    if (clause?.name !== undefined) names.add(clause.name.text);
    const bindings = clause?.namedBindings;
    if (bindings !== undefined && ts.isNamedImports(bindings)) for (const element of bindings.elements) names.add(element.name.text);
    if (bindings !== undefined && ts.isNamespaceImport(bindings)) names.add(`* as ${bindings.name.text}`);
    imports.set(module, names);
  }
  return imports;
}
