import ts from 'typescript';

/**
 * The switch to named slots: semantic steps written with positional callbacks become named placeholders and
 * one named object. One shot, before 0.1.0, on corpora we own.
 *
 * Each Cucumber placeholder is named after the callback parameter it fed and keeps its type
 * (`{string}` → `{orderId:string}`); a name that carries meaning for the library (`{actor}`,
 * `{verb}`, `{outcome}`…) stays and is destructured under the parameter's name. The parameter left
 * after the captures was the step's attachment: it becomes `table` or `docString`.
 */

const KEYWORDS = new Set(['Given', 'When', 'Then']);

const OPERATIONS = new Set([
  'ActorIs', 'ActorHasRoles', 'ActorHasAccessTo', 'ResourceOwnedBy', 'ActorProperty', 'ActorSignedIn',
  'ActorSignedOut', 'ActorHasInvalidCredentials', 'ActorPerforms', 'EventReceived', 'Result', 'HttpStatus',
  'SideEffect', 'State', 'OperationRequested',
]);

/** Operations whose callback receives what the library brings before the Gherkin's values. */
const BROUGHT_FIRST = new Set(['SideEffect', 'EventReceived']);

/** Names that mean something to the library: kept in the phrase, whatever the parameter is called. */
const MEANINGFUL = new Set(['actor', 'actorName', 'actorType', 'verb', 'action', 'outcome', 'entity', 'state', 'resource', 'handler']);

/** Cucumber's own parameter types: never a free placeholder. */
const BUILT_IN = new Set(['int', 'float', 'word', 'string', 'bigdecimal', 'double', 'biginteger', 'byte', 'short', 'long', '']);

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

interface Placeholder {
  /** `string` for `{string}`, '' for `{}`. */
  readonly type: string;
  readonly start: number;
  readonly end: number;
}

/** A placeholder's new writing and the key its value arrives under. */
interface Naming {
  readonly written: string;
  readonly key: string;
}

export interface MigrationOptions {
  /** The type of the former default actor: an `ActorPerforms` naming it in words gets it as a placeholder. */
  readonly defaultActor?: string;
  /** The corpus ran with `freePlaceholders`: an undeclared `{name}` matched one word (`\\S+`), and keeps doing so. */
  readonly freePlaceholders?: boolean;
}

export function migrateNamed(source: string, fileName = 'steps.ts', options: MigrationOptions = {}): Migration {
  const file = ts.createSourceFile(fileName, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const edits: Edit[] = [];
  const manual: string[] = [];
  let migrated = 0;

  const where = (node: ts.Node) => `${fileName}:${file.getLineAndCharacterOfPosition(node.getStart(file)).line + 1}`;

  const visit = (node: ts.Node): void => {
    const operation = operationOf(node);
    if (operation !== undefined) {
      const outcome = migrateCall(node as ts.CallExpression, operation, file, options);
      if (typeof outcome === 'string') manual.push(`${where(node)}  ${outcome}`);
      else if (outcome.length > 0) {
        edits.push(...outcome);
        migrated += 1;
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(file);

  const content = applyEdits(source, edits);
  return { content: migrated === 0 ? content : withoutOrphanedImports(source, content, fileName), migrated, manual };
}

/**
 * The imports the migration orphaned: a parameter's annotation (`customer: Customer`) was their
 * only use. Only those go — a name already unused before is the project's business.
 */
export function withoutOrphanedImports(before: string, after: string, fileName: string): string {
  const file = ts.createSourceFile(fileName, after, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const edits: Edit[] = [];
  for (const statement of file.statements) {
    if (!ts.isImportDeclaration(statement)) continue;
    const bindings = statement.importClause?.namedBindings;
    if (bindings === undefined || !ts.isNamedImports(bindings) || statement.importClause?.name !== undefined) continue;

    const outside = (text: string) => text.slice(0, statement.getStart(file)) + text.slice(statement.getEnd());
    const kept = bindings.elements.filter((element) => {
      const name = element.name.text;
      return uses(outside(after), name) > 0 || uses(before, name) <= 1;
    });
    if (kept.length === bindings.elements.length) continue;

    const text = kept.length === 0 ? '' : `{ ${kept.map((element) => element.getText(file)).join(', ')} }`;
    if (text === '') edits.push({ start: statement.getFullStart(), end: statement.getEnd(), text: '' });
    else edits.push({ start: bindings.getStart(file), end: bindings.getEnd(), text });
  }
  return applyEdits(after, edits);
}

function uses(text: string, name: string): number {
  return [...text.matchAll(new RegExp(`(?<![\\w$.])${name.replace(/\$/g, '\\$')}(?![\\w$])`, 'g'))].length;
}

function operationOf(node: ts.Node): string | undefined {
  if (!ts.isCallExpression(node) || !ts.isPropertyAccessExpression(node.expression)) return undefined;
  const target = node.expression.expression;
  const name = node.expression.name.text;
  return ts.isIdentifier(target) && KEYWORDS.has(target.text) && OPERATIONS.has(name) ? name : undefined;
}

/** The edits of one semantic step and of its `.via` ways, or why it is left to a person. */
function migrateCall(call: ts.CallExpression, operation: string, file: ts.SourceFile, options: MigrationOptions): Edit[] | string {
  const [patternNode] = call.arguments;
  if (patternNode === undefined || !(ts.isStringLiteral(patternNode) || ts.isNoSubstitutionTemplateLiteral(patternNode))) {
    return 'phrase is not a string literal: name its placeholders by hand';
  }
  const original = patternNode.text;
  if (/\{[^}]*:[^}]*\}/.test(original)) return [];
  const last = call.arguments[call.arguments.length - 1];
  const callback = last !== undefined && last !== patternNode && isFunction(last) ? last : undefined;
  const ways = waysOf(call);

  if (callback !== undefined && alreadyNamed(callback, operation)) return [];

  // The former default actor was injected first: written as a word in the phrase, it becomes its placeholder.
  const defaulted = operation === 'ActorPerforms' && callback !== undefined && !placeholdersOf(original).some((placeholder) => placeholder.type === 'actor');
  const at = defaulted && options.defaultActor !== undefined ? wordIndex(original, options.defaultActor) : -1;
  if (defaulted && at === -1) return 'ActorPerforms without {actor} relied on the default actor: write the actor in the phrase';
  const pattern = at === -1 ? original : `${original.slice(0, at)}{${options.defaultActor}}${original.slice(at + (options.defaultActor ?? '').length)}`;
  const placeholders = placeholdersOf(pattern);
  const injected = at === -1 ? undefined : placeholders.find((placeholder) => placeholder.start === at);

  const brought = BROUGHT_FIRST.has(operation) ? 1 : 0;
  // `{handler}` was taken out of the callback's arguments: the parameters map to the other captures.
  const captured = operation === 'EventReceived' ? placeholders.filter((placeholder) => placeholder.type !== 'handler') : placeholders;
  // Parameter order: the injected actor came first, whatever its place in the phrase.
  const fed = injected === undefined ? captured : [injected, ...captured.filter((placeholder) => placeholder !== injected)];

  let parameters: readonly ts.ParameterDeclaration[] = [];
  if (callback !== undefined) {
    parameters = callback.parameters.filter((parameter) => !isThisParameter(parameter)).slice(brought);
    if (parameters.length > fed.length + 1) return `callback takes ${parameters.length} values, the phrase captures ${fed.length}`;
    if (parameters.some((parameter) => !ts.isIdentifier(parameter.name))) return 'callback destructures a positional parameter: migrate it by hand';
  }

  const fieldNames = callback === undefined && operation === 'OperationRequested' ? expectedFields(call) : undefined;
  const namings = namePlaceholders(placeholders, fed, parameters, fieldNames, injected, options.freePlaceholders === true);
  if (typeof namings === 'string') return namings;

  const edits: Edit[] = [];
  const phrase = rewritePhrase(pattern, placeholders, namings);
  if (phrase !== original) edits.push({ start: patternNode.getStart(file) + 1, end: patternNode.getEnd() - 1, text: escapeQuotes(phrase, patternNode, file) });

  for (const code of [callback, ...ways].filter((candidate): candidate is ts.ArrowFunction | ts.FunctionExpression => candidate !== undefined)) {
    const rewritten = rewriteParameters(code, brought, fed, namings, file);
    if (typeof rewritten === 'string') return rewritten;
    if (rewritten !== undefined) edits.push(rewritten);
  }
  return edits;
}

function isFunction(node: ts.Node): node is ts.ArrowFunction | ts.FunctionExpression {
  return ts.isArrowFunction(node) || ts.isFunctionExpression(node);
}

function isThisParameter(parameter: ts.ParameterDeclaration): boolean {
  return ts.isIdentifier(parameter.name) && parameter.name.text === 'this';
}

/** Since 065, a fact's callback receives its system first: `(db, { hash })` is migrated already. */
const SYSTEM_FIRST = new Set(['State', 'ResourceInScope']);

/** A callback already taking one object (after what the library brings) is left as it is. */
function alreadyNamed(callback: ts.ArrowFunction | ts.FunctionExpression, operation: string): boolean {
  const parameters = callback.parameters.filter((parameter) => !isThisParameter(parameter));
  const named = parameters[BROUGHT_FIRST.has(operation) ? 1 : 0];
  if (named !== undefined && ts.isObjectBindingPattern(named.name)) return true;
  const afterSystem = SYSTEM_FIRST.has(operation) ? parameters[1] : undefined;
  return afterSystem !== undefined && ts.isObjectBindingPattern(afterSystem.name);
}

/** The callbacks of `.via(label, callback)` chained on the step. */
function waysOf(call: ts.CallExpression): (ts.ArrowFunction | ts.FunctionExpression)[] {
  const ways: (ts.ArrowFunction | ts.FunctionExpression)[] = [];
  let node: ts.Node = call;
  while (ts.isPropertyAccessExpression(node.parent) && node.parent.name.text === 'via' && ts.isCallExpression(node.parent.parent)) {
    const via = node.parent.parent;
    const way = via.arguments[1];
    if (way !== undefined && isFunction(way)) ways.push(way);
    node = via;
  }
  return ways;
}

/** `params('orderId')`, `body('quantity', 'variables.sku')`: the names, in order, last segment for a path. */
function expectedFields(call: ts.CallExpression): string[] | undefined {
  const names: string[] = [];
  for (const argument of call.arguments) {
    if (!ts.isCallExpression(argument) || !ts.isIdentifier(argument.expression)) continue;
    if (argument.expression.text !== 'params' && argument.expression.text !== 'body') continue;
    for (const name of argument.arguments) {
      if (!ts.isStringLiteral(name)) return undefined;
      names.push(name.text.split('.').pop() ?? name.text);
    }
  }
  return names.length === 0 ? undefined : names;
}

/** The Cucumber placeholders of a phrase, escapes skipped. */
export function placeholdersOf(pattern: string): Placeholder[] {
  const found: Placeholder[] = [];
  for (let index = 0; index < pattern.length; index += 1) {
    if (pattern[index] === '\\') {
      index += 1;
      continue;
    }
    if (pattern[index] !== '{') continue;
    const end = pattern.indexOf('}', index);
    if (end === -1) break;
    found.push({ type: pattern.slice(index + 1, end).trim(), start: index, end: end + 1 });
    index = end;
  }
  return found;
}

function namePlaceholders(
  placeholders: readonly Placeholder[],
  fed: readonly Placeholder[],
  parameters: readonly ts.ParameterDeclaration[],
  fieldNames: readonly string[] | undefined,
  injected: Placeholder | undefined,
  freePlaceholders: boolean,
): Map<Placeholder, Naming> | string {
  if (fieldNames !== undefined && fieldNames.length !== fed.length) {
    return `params(…)/body(…) name ${fieldNames.length} values, the phrase captures ${fed.length}`;
  }

  const namings = new Map<Placeholder, Naming>();
  const taken = new Set<string>();
  const unique = (name: string): string => {
    let candidate = name;
    for (let index = 2; taken.has(candidate); index += 1) candidate = `${name}${index}`;
    taken.add(candidate);
    return candidate;
  };

  for (const placeholder of placeholders) {
    const index = fed.indexOf(placeholder);
    const parameter = index === -1 ? undefined : parameters[index];
    const wanted = fieldNames?.[index] ?? (parameter === undefined ? undefined : (parameter.name as ts.Identifier).text.replace(/^_+/, ''));
    const free = freePlaceholders && placeholder !== injected && !BUILT_IN.has(placeholder.type) && !MEANINGFUL.has(placeholder.type);
    const type = placeholder.type === '' ? 'text' : free ? 'word' : placeholder.type;

    if ((MEANINGFUL.has(type) || placeholder === injected) && !taken.has(type)) {
      taken.add(type);
      namings.set(placeholder, { written: `{${type}}`, key: type });
      continue;
    }
    const fallback = free ? placeholder.type : type;
    const key = unique(wanted !== undefined && wanted !== '' && wanted !== 'table' && wanted !== 'docString' ? wanted : fallback);
    namings.set(placeholder, { written: key === type ? `{${type}}` : `{${key}:${type}}`, key });
  }
  return namings;
}

function rewritePhrase(pattern: string, placeholders: readonly Placeholder[], namings: ReadonlyMap<Placeholder, Naming>): string {
  let result = '';
  let at = 0;
  for (const placeholder of placeholders) {
    result += pattern.slice(at, placeholder.start) + (namings.get(placeholder)?.written ?? pattern.slice(placeholder.start, placeholder.end));
    at = placeholder.end;
  }
  return result + pattern.slice(at);
}

function escapeQuotes(phrase: string, literal: ts.StringLiteral | ts.NoSubstitutionTemplateLiteral, file: ts.SourceFile): string {
  const quote = literal.getText(file)[0];
  return phrase.replace(/\\/g, '\\\\').replace(new RegExp(quote === '`' ? '`' : quote ?? "'", 'g'), `\\${quote}`);
}

/** `(actor: Customer, orderId: string, payload: string)` → `({ actor, orderId, docString: payload })`. */
function rewriteParameters(
  code: ts.ArrowFunction | ts.FunctionExpression,
  brought: number,
  fed: readonly Placeholder[],
  namings: ReadonlyMap<Placeholder, Naming>,
  file: ts.SourceFile,
): Edit | string | undefined {
  const all = code.parameters;
  const leading = all.filter(isThisParameter).length;
  const values = all.slice(leading + brought);
  if (values.length === 0) return undefined;
  if (values.some((parameter) => !ts.isIdentifier(parameter.name))) return 'a way destructures a positional parameter: migrate it by hand';
  if (values.length > fed.length + 1) return `a callback takes ${values.length} values, the phrase captures ${fed.length}`;

  const members = values.map((parameter, index) => {
    const name = (parameter.name as ts.Identifier).text;
    const placeholder = fed[index];
    const key = placeholder === undefined ? attachmentKey(parameter, file) : (namings.get(placeholder)?.key ?? name);
    return key === name ? name : `${key}: ${name}`;
  });

  const first = values[0] as ts.ParameterDeclaration;
  const lastValue = values[values.length - 1] as ts.ParameterDeclaration;
  const start = first.getStart(file);
  const end = lastValue.getEnd();
  const object = `{ ${members.join(', ')} }`;

  // `x => …` has no parentheses to keep: they are added around the object.
  const bare = ts.isArrowFunction(code) && all.length === 1 && code.getText(file).trimStart().startsWith((first.name as ts.Identifier).text);
  return { start, end, text: bare ? `(${object})` : object };
}

/** The parameter after the captures held the step's DataTable or DocString. */
function attachmentKey(parameter: ts.ParameterDeclaration, file: ts.SourceFile): 'table' | 'docString' {
  const annotation = parameter.type?.getText(file) ?? '';
  const name = (parameter.name as ts.Identifier).text;
  return /DataTable|\[\]\[\]/.test(annotation) || /table|rows/i.test(name) ? 'table' : 'docString';
}

function applyEdits(source: string, edits: readonly Edit[]): string {
  return [...edits].sort((a, b) => b.start - a.start).reduce((text, edit) => text.slice(0, edit.start) + edit.text + text.slice(edit.end), source);
}

/** Where `word` first stands alone in the phrase, outside any placeholder; -1 when it does not. */
function wordIndex(pattern: string, word: string): number {
  const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  for (const match of pattern.matchAll(new RegExp(`(?<![\\w{])${escaped}(?![\\w}])`, 'g'))) {
    const before = pattern.slice(0, match.index);
    if (before.lastIndexOf('{') <= before.lastIndexOf('}')) return match.index ?? -1;
  }
  return -1;
}
