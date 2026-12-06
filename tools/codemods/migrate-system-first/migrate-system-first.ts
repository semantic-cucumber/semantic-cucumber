import ts from 'typescript';

/**
 * The 065 switch: the callback of a `State` or a `ResourceInScope` receives its system first, then the named
 * object. `({ hash }) => shippingDb.seed(hash)` becomes
 * `(shippingDb, { hash }) => shippingDb.seed(hash)`; a system reached by a path is named after its last
 * segment, and the body reads it through the parameter: `(readOrder, { orderId }) => readOrder.succeeds(…)`.
 */

const KEYWORDS = new Set(['Given', 'Then']);
const OPERATIONS = new Set(['State', 'ResourceInScope']);

export interface Migration {
  readonly content: string;
  readonly migrated: number;
  /** What the codemod will not guess, with where it is. */
  readonly manual: readonly string[];
}

interface Edit {
  readonly start: number;
  readonly end: number;
  readonly text: string;
}

type Callback = ts.ArrowFunction | ts.FunctionExpression;

export function migrateSystemFirst(source: string, fileName = 'steps.ts'): Migration {
  const file = ts.createSourceFile(fileName, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const edits: Edit[] = [];
  const manual: string[] = [];
  let migrated = 0;

  const where = (node: ts.Node) => `${fileName}:${file.getLineAndCharacterOfPosition(node.getStart(file)).line + 1}`;

  const visit = (node: ts.Node): void => {
    if (isFactCall(node)) {
      const outcome = migrateCall(node, file);
      if (typeof outcome === 'string') manual.push(`${where(node)}  ${outcome}`);
      else if (outcome.length > 0) {
        edits.push(...outcome);
        migrated += 1;
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(file);

  return { content: applyEdits(source, edits), migrated, manual };
}

function isFactCall(node: ts.Node): node is ts.CallExpression {
  if (!ts.isCallExpression(node) || !ts.isPropertyAccessExpression(node.expression)) return false;
  const target = node.expression.expression;
  return ts.isIdentifier(target) && KEYWORDS.has(target.text) && OPERATIONS.has(node.expression.name.text);
}

/** The edits of one short-form step, or why it is left to a person. A fact declared alone has nothing to migrate. */
function migrateCall(call: ts.CallExpression, file: ts.SourceFile): Edit[] | string {
  const system = call.arguments[1];
  const last = call.arguments[call.arguments.length - 1];
  if (call.arguments.length < 3 || system === undefined || last === undefined || !isCallback(last)) return [];

  const values = last.parameters.filter((parameter) => !isThisParameter(parameter));
  const [first] = values;
  // A callback that reads nothing receives the system and ignores it.
  if (first === undefined) return [];
  if (!ts.isObjectBindingPattern(first.name)) {
    if (values.length >= 2) return [];
    return 'one parameter that does not destructure: the system first, or the named object? Write (system, { … }) by hand';
  }

  if (!isPath(system)) return 'the system is not a name nor a path: name the first parameter by hand';
  const path = system.getText(file);
  const name = lastSegment(system);
  if (collides(last, name, path, file)) return `"${name}" already names something in the callback: name the system parameter by hand`;

  return [{ start: first.getStart(file), end: first.getStart(file), text: `${name}, ` }, ...readingThrough(last, path, name, file)];
}

function isCallback(node: ts.Node): node is Callback {
  return ts.isArrowFunction(node) || ts.isFunctionExpression(node);
}

function isThisParameter(parameter: ts.ParameterDeclaration): boolean {
  return ts.isIdentifier(parameter.name) && parameter.name.text === 'this';
}

/** `shippingDb`, `carrier.findParcel`, `libraryDb.tables.loans`. */
function isPath(node: ts.Node): node is ts.Identifier | ts.PropertyAccessExpression {
  if (ts.isIdentifier(node)) return true;
  return ts.isPropertyAccessExpression(node) && ts.isIdentifier(node.name) && isPath(node.expression);
}

function lastSegment(node: ts.Identifier | ts.PropertyAccessExpression): string {
  return ts.isIdentifier(node) ? node.text : node.name.text;
}

/** The parameter's name, already standing for something else in the callback than the system itself. */
function collides(callback: Callback, name: string, path: string, file: ts.SourceFile): boolean {
  let found = false;
  const visit = (node: ts.Node): void => {
    if (found) return;
    if (isPath(node) && node.getText(file) === path) return;
    const isMemberName = ts.isPropertyAccessExpression(node.parent) && node.parent.name === node;
    if (ts.isIdentifier(node) && node.text === name && !isMemberName) found = true;
    ts.forEachChild(node, visit);
  };
  ts.forEachChild(callback, visit);
  return found;
}

/** Each use of the system's path in the body, read through the parameter instead. A bare name reads as it was. */
function readingThrough(callback: Callback, path: string, name: string, file: ts.SourceFile): Edit[] {
  if (path === name) return [];
  const edits: Edit[] = [];
  const visit = (node: ts.Node): void => {
    if (isPath(node) && node.getText(file) === path) {
      edits.push({ start: node.getStart(file), end: node.getEnd(), text: name });
      return;
    }
    ts.forEachChild(node, visit);
  };
  visit(callback.body);
  return edits;
}

function applyEdits(source: string, edits: readonly Edit[]): string {
  return [...edits].sort((a, b) => b.start - a.start).reduce((text, edit) => text.slice(0, edit.start) + edit.text + text.slice(edit.end), source);
}
