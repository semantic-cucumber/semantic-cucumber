import ts from 'typescript';

/** One key of the input of an exec, as its positional parameter declared it. */
interface InputKey {
  readonly key: string;
  readonly type: string;
  readonly optional: boolean;
  readonly initializer?: string;
  readonly read: boolean;
}

/** The keys each use case takes, under its name, and under `name.by('trigger')` for a trigger. */
export type DeclaredInputs = ReadonlyMap<string, readonly (readonly string[])[]>;

export interface Migration {
  readonly content: string;
  readonly migrated: number;
  readonly manual: readonly string[];
}

export interface Edit {
  readonly start: number;
  readonly end: number;
  readonly text: string;
}

interface ExecSite {
  readonly exec: ts.ArrowFunction | ts.FunctionExpression;
  readonly owner: string;
  /** How many leading parameters are not values today: http and the actor for a route, the actor for a screen. */
  readonly leading: number;
}

export const parse = (source: string, file: string): ts.SourceFile => ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);

export function propertyNamed(object: ts.ObjectLiteralExpression, name: string): ts.PropertyAssignment | undefined {
  return object.properties.find((property): property is ts.PropertyAssignment => ts.isPropertyAssignment(property) && property.name.getText() === name);
}

export function declaredNameOf(node: ts.Node): string | undefined {
  for (let current: ts.Node | undefined = node; current !== undefined; current = current.parent) {
    if (ts.isVariableDeclaration(current) && ts.isIdentifier(current.name)) return current.name.text;
  }
  return undefined;
}

/** `current` in `http: { current: { route, exec } }`: the entry sits under a named key of the `http` or `ui` table. */
export function triggerOf(entry: ts.ObjectLiteralExpression): string | undefined {
  const holder = entry.parent;
  if (!ts.isPropertyAssignment(holder)) return undefined;
  const name = holder.name.getText();
  if (name === 'http' || name === 'ui') return undefined;
  const table = holder.parent.parent;
  return ts.isPropertyAssignment(table) && ['http', 'ui'].includes(table.name.getText()) ? name.replace(/^['"]|['"]$/g, '') : undefined;
}

export function isUseCaseDeclaration(node: ts.Node): node is ts.CallExpression {
  return ts.isCallExpression(node) && /^(?:UseCases\.create|UseCase\.define)$/.test(node.expression.getText());
}

/** Inside `UseCases.create(…)`, or the `UseCase.define(…)` of the library's own tests: an `exec` elsewhere is another's. */
function declaresUseCase(node: ts.Node): boolean {
  for (let current: ts.Node | undefined = node.parent; current !== undefined; current = current.parent) {
    if (isUseCaseDeclaration(current)) return true;
  }
  return false;
}

function execSitesOf(file: ts.SourceFile): ExecSite[] {
  const sites: ExecSite[] = [];
  const visit = (node: ts.Node): void => {
    if (ts.isObjectLiteralExpression(node) && declaresUseCase(node)) {
      const exec = propertyNamed(node, 'exec')?.initializer;
      const declares = propertyNamed(node, 'route') !== undefined || propertyNamed(node, 'access') !== undefined || propertyNamed(node, 'description') !== undefined;
      if (exec !== undefined && declares && (ts.isArrowFunction(exec) || ts.isFunctionExpression(exec))) {
        const name = declaredNameOf(node);
        const trigger = triggerOf(node);
        const ofRoute = propertyNamed(node, 'route') !== undefined;
        sites.push({ exec, owner: name === undefined ? '' : trigger === undefined ? name : `${name}.by('${trigger}')`, leading: ofRoute ? 2 : 1 });
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(file);
  return sites;
}

function literalTypeOf(initializer: ts.Expression): string | undefined {
  if (ts.isStringLiteralLike(initializer)) return 'string';
  if (ts.isNumericLiteral(initializer)) return 'number';
  if (initializer.kind === ts.SyntaxKind.TrueKeyword || initializer.kind === ts.SyntaxKind.FalseKeyword) return 'boolean';
  return undefined;
}

function isReadIn(body: ts.Node, name: string): boolean {
  let read = false;
  const visit = (node: ts.Node): void => {
    if (ts.isIdentifier(node) && node.text === name) read = true;
    if (!read) ts.forEachChild(node, visit);
  };
  visit(body);
  return read;
}

/**
 * Refused when a parameter cannot become a key: a rest, a pattern, a default the codemod cannot type, a name that would
 * give no key or the key of another. A value the exec reads keeps its name, the body reading it under that name.
 */
function inputKeysOf(site: ExecSite): InputKey[] | { readonly refused: string } {
  const keys: InputKey[] = [];
  for (const parameter of site.exec.parameters.slice(site.leading)) {
    const type = parameter.type?.getText() ?? (parameter.initializer === undefined ? undefined : literalTypeOf(parameter.initializer));
    if (parameter.dotDotDotToken !== undefined || !ts.isIdentifier(parameter.name) || type === undefined) return { refused: parameter.getText() };
    const name = parameter.name.text;
    const read = !name.startsWith('_') || isReadIn(site.exec.body, name);
    const key = read ? name : name.replace(/^_+/, '');
    const taken = site.exec.parameters.slice(site.leading).some((other) => other !== parameter && ts.isIdentifier(other.name) && [other.name.text, other.name.text.replace(/^_+/, '')].includes(key));
    if (key === '' || taken) return { refused: parameter.getText() };
    keys.push({
      key,
      type,
      optional: parameter.questionToken !== undefined || parameter.initializer !== undefined,
      ...(parameter.initializer === undefined ? {} : { initializer: parameter.initializer.getText() }),
      read,
    });
  }
  return keys;
}

function inputParameterOf(keys: readonly InputKey[]): string {
  const type = `{ ${keys.map((key) => `${key.key}${key.optional ? '?' : ''}: ${key.type}`).join('; ')} }`;
  const read = keys.filter((key) => key.read);
  if (read.length === 0) return `_input: ${type}`;
  return `{ ${read.map((key) => (key.initializer === undefined ? key.key : `${key.key} = ${key.initializer}`)).join(', ')} }: ${type}`;
}

/** The keys every exec of these sources takes, for the calls of `performs` of any file of the project. */
export function inputKeysDeclaredIn(sources: readonly { readonly file: string; readonly source: string }[]): DeclaredInputs {
  const declared = new Map<string, (readonly string[])[]>();
  for (const { file, source } of sources) {
    if (!source.includes('exec')) continue;
    for (const site of execSitesOf(parse(source, file))) {
      if (site.owner === '') continue;
      const keys = inputKeysOf(site);
      if (!Array.isArray(keys)) continue;
      declared.set(site.owner, [...(declared.get(site.owner) ?? []), keys.map((key) => key.key)]);
    }
  }
  return declared;
}

export function lineOf(file: ts.SourceFile, node: ts.Node): number {
  return file.getLineAndCharacterOfPosition(node.getStart(file)).line + 1;
}

/** An exec the codemod already wrote: run twice, it would take the input of a route for its actor. */
function alreadyTakesItsInput(parameters: ts.NodeArray<ts.ParameterDeclaration>): boolean {
  const second = parameters[1]!;
  return parameters.length === 2 && (ts.isObjectBindingPattern(second.name) || second.name.getText() === '_input');
}

function execEditsOf(file: ts.SourceFile, name: string, manual: string[], actorTypes: Set<string>): Edit[] {
  const edits: Edit[] = [];
  for (const site of execSitesOf(file)) {
    const parameters = site.exec.parameters;
    if (parameters.length <= 1 || alreadyTakesItsInput(parameters)) continue;
    const keys = inputKeysOf(site);
    if (!Array.isArray(keys)) {
      manual.push(`${name}:${lineOf(file, site.exec)}  the exec of ${site.owner === '' ? 'a use case' : site.owner} takes a value the codemod cannot turn into a key: ${keys.refused}`);
      continue;
    }
    const last = parameters[parameters.length - 1]!;
    const actor = site.leading === 2 ? parameters[1]! : undefined;
    if (actor !== undefined && ts.isIdentifier(actor.name) && isReadIn(site.exec.body, actor.name.text)) {
      manual.push(`${name}:${lineOf(file, site.exec)}  the exec of ${site.owner === '' ? 'a use case' : site.owner} reads its actor ${actor.name.text}: pass what it reads in the input`);
      continue;
    }
    const actorType = actor?.type;
    if (actorType !== undefined && ts.isTypeReferenceNode(actorType) && ts.isIdentifier(actorType.typeName)) actorTypes.add(actorType.typeName.text);
    edits.push({ start: parameters[0]!.getEnd(), end: last.getEnd(), text: keys.length === 0 ? '' : `, ${inputParameterOf(keys)}` });
  }
  return edits;
}

/** `placeOrder`, `cart.placeOrder` and `placeOrder.by('legacy')`, each under the name its exec was declared with. */
function playedUseCaseOf(expression: ts.Expression): string | undefined {
  if (ts.isIdentifier(expression)) return expression.text;
  if (ts.isPropertyAccessExpression(expression)) return expression.name.text;
  if (ts.isCallExpression(expression) && ts.isPropertyAccessExpression(expression.expression) && expression.expression.name.text === 'by') {
    const [trigger] = expression.arguments;
    const useCase = playedUseCaseOf(expression.expression.expression);
    return useCase !== undefined && trigger !== undefined && ts.isStringLiteralLike(trigger) ? `${useCase}.by('${trigger.text}')` : undefined;
  }
  return undefined;
}

function sameKeys(declarations: readonly (readonly string[])[]): boolean {
  return declarations.every((keys) => keys.join('\u0000') === declarations[0]!.join('\u0000'));
}

function isPerforms(node: ts.Node): node is ts.CallExpression {
  return ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression) && node.expression.name.text === 'performs';
}

function performsAUseCase(value: ts.Node): boolean {
  return isPerforms(value) || ts.forEachChild(value, performsAUseCase) === true;
}

/** Between two arguments stand a comma and blanks: anything else is a comment, which rewriting the arguments would drop. */
function holdsAComment(file: ts.SourceFile, passed: readonly ts.Node[], closing: number): boolean {
  return passed.some((argument, index) => /[^\s,]/.test(file.text.slice(argument.getEnd(), passed[index + 1]?.getStart(file) ?? closing)));
}

function performsEditsOf(file: ts.SourceFile, name: string, declared: DeclaredInputs, manual: string[]): Edit[] {
  const edits: Edit[] = [];
  const visit = (node: ts.Node): void => {
    ts.forEachChild(node, visit);
    if (!isPerforms(node)) return;
    const [useCase, ...values] = node.arguments;
    if (useCase === undefined) return;
    const played = playedUseCaseOf(useCase);
    const said = `${name}:${lineOf(file, node)}  performs(${useCase.getText()}, …)`;
    const declarations = played === undefined ? undefined : declared.get(played);
    if (declarations === undefined) {
      if (values.length > 0) manual.push(`${said}: the exec of this use case was not found`);
      return;
    }
    if (!sameKeys(declarations)) return void manual.push(`${said}: several use cases of this name declare different inputs`);
    const keys = declarations[0]!;
    if (keys.length === 0) return;
    if (values.some((value) => ts.isSpreadElement(value))) return void manual.push(`${said}: a spread value has no key`);
    if (values.length > keys.length) return void manual.push(`${said}: more values than the exec takes`);
    if (values.some(performsAUseCase)) return void manual.push(`${said}: one of its values performs a use case, migrate it after that one`);
    if (holdsAComment(file, [useCase, ...values], node.getEnd() - 1)) return void manual.push(`${said}: a comment stands between its values`);
    const written = values.map((value, index) => (value.getText() === keys[index] ? keys[index]! : `${keys[index]}: ${value.getText()}`));
    const input = written.length === 0 ? '{}' : `{ ${written.join(', ')} }`;
    edits.push({ start: useCase.getEnd(), end: values.length === 0 ? useCase.getEnd() : values[values.length - 1]!.getEnd(), text: `, ${input}` });
  };
  visit(file);
  return edits;
}

export function applied(source: string, edits: readonly Edit[]): string {
  return [...edits].sort((first, second) => second.start - first.start).reduce((content, edit) => content.slice(0, edit.start) + edit.text + content.slice(edit.end), source);
}

function isNamedOutsideImports(file: ts.SourceFile, name: string): boolean {
  let named = false;
  const visit = (node: ts.Node): void => {
    if (ts.isImportDeclaration(node) || named) return;
    if (ts.isIdentifier(node) && node.text === name) named = true;
    ts.forEachChild(node, visit);
  };
  visit(file);
  return named;
}

/** The edit that takes one name out of the imports: its specifier with its comma, or the whole import it was alone in. */
function importRemovalOf(file: ts.SourceFile, source: string, name: string): Edit | undefined {
  for (const statement of file.statements) {
    const bindings = ts.isImportDeclaration(statement) ? statement.importClause?.namedBindings : undefined;
    if (bindings === undefined || !ts.isNamedImports(bindings)) continue;
    const at = bindings.elements.findIndex((element) => element.name.text === name);
    if (at === -1) continue;
    if (bindings.elements.length === 1 && (statement as ts.ImportDeclaration).importClause?.name === undefined) {
      const start = statement.getStart(file);
      const lineEnd = source[statement.getEnd()] === '\n' ? statement.getEnd() + 1 : statement.getEnd();
      const betweenBlankLines = source.slice(start - 2, start) === '\n\n' && source[lineEnd] === '\n';
      return { start, end: betweenBlankLines ? lineEnd + 1 : lineEnd, text: '' };
    }
    const element = bindings.elements[at]!;
    const next = bindings.elements[at + 1];
    return next === undefined ? { start: bindings.elements[at - 1]!.getEnd(), end: element.getEnd(), text: '' } : { start: element.getStart(file), end: next.getStart(file), text: '' };
  }
  return undefined;
}

/** A type of actor the execs of the routes were alone to name is no longer imported: left, it fails a strict compile. */
export function withoutOrphanedImports(content: string, name: string, actorTypes: ReadonlySet<string>): string {
  return [...actorTypes].reduce((current, actorType) => {
    const file = parse(current, name);
    const removal = isNamedOutsideImports(file, actorType) ? undefined : importRemovalOf(file, current, actorType);
    return removal === undefined ? current : applied(current, [removal]);
  }, content);
}

/**
 * The switch of the 187 and the 189 on one file: the exec of a route loses its actor, every exec receives its values as
 * one object, and each `performs(useCase, a, b)` passes them under the keys the exec of that use case names.
 */
export function migrateUseCaseInput(source: string, name: string, declared: DeclaredInputs): Migration {
  const file = parse(source, name);
  const manual: string[] = [];
  const actorTypes = new Set<string>();
  const edits = [...execEditsOf(file, name, manual, actorTypes), ...performsEditsOf(file, name, declared, manual)];
  return { content: withoutOrphanedImports(applied(source, edits), name, actorTypes), migrated: edits.length, manual };
}
