import ts from 'typescript';

/**
 * The 103 switch: a phrase whose body can repeat chains it behind its head. `Then.SideEffect`, `Then.State` and
 * `Then.OperationRequested` become `Then.Fact(phrase)` and the verb of what each reads; a short `Given.State` chains
 * `.applyIn`; an act written with `.way` puts its default way back in its head, its variants in `.via`. The arguments are kept as written, so is the layout of
 * a call: only the head and the verb change, and an absence says when it is read.
 */

const LIBRARY = '@semantic-cucumber/cucumber';

export interface Migration {
  readonly content: string;
  readonly migrated: number;
  /** What the codemod will not decide, with where it is. */
  readonly manual: readonly string[];
}

export interface OneFormOptions {
  /** What a page shows, as the steps name it (`CartPage.lines`, `Layout.toasts.shown`): read now, by `.holdsIn`. */
  readonly shown: ReadonlySet<string>;
  readonly file?: string;
}

interface Edit {
  readonly start: number;
  readonly end: number;
  readonly text: string;
}

/** A call rewritten: its head, the verb of its body, and the arguments of the body when they change. */
interface Rewrite {
  readonly head: string;
  readonly verb: string;
  /** Absent when the arguments stay as written. */
  readonly args?: readonly RewrittenArgument[];
  readonly imports?: readonly string[];
  readonly note?: string;
}

/** An argument of the body: its text, and the node it comes from, whose column its continuation lines follow. */
interface RewrittenArgument {
  readonly text: string;
  readonly from?: ts.Node;
}

const MIGRATED = new Set(['Then.SideEffect', 'Then.State', 'Then.OperationRequested', 'Given.State']);
const BROWSER_SNAPSHOTS = /^Browser\.(route|storage|cookies)$/;

export function migrateOneForm(source: string, { shown, file = 'steps.ts' }: OneFormOptions): Migration {
  const tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const edits: Edit[] = [];
  const manual: string[] = [];
  const imports = new Set<string>();
  let migrated = 0;

  const where = (node: ts.Node) => `${file}:${tree.getLineAndCharacterOfPosition(node.getStart(tree)).line + 1}`;

  const budgets = namedBudgets(tree);
  const visit = (node: ts.Node): void => {
    const ways = ts.isCallExpression(node) ? waysInHead(node, tree) : [];
    if (ways.length > 0) {
      edits.push(...ways);
      migrated += 1;
    }
    const kind = ts.isCallExpression(node) ? stepKind(node) : undefined;
    if (kind !== undefined && ts.isCallExpression(node)) {
      const rewrite = rewriteOf(kind, node, tree, shown, budgets);
      if (typeof rewrite === 'string') manual.push(`${where(node)}  ${rewrite}`);
      else if (rewrite !== undefined) {
        edits.push({ start: node.getStart(tree), end: node.getEnd(), text: rendered(rewrite, node, tree) });
        for (const name of rewrite.imports ?? []) imports.add(name);
        if (rewrite.note !== undefined) manual.push(`${where(node)}  ${rewrite.note}`);
        migrated += 1;
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(tree);

  if (migrated === 0) return { content: source, migrated, manual };
  const imported = importing([...imports], tree);
  if (typeof imported === 'string') manual.push(`${file}:1  ${imported}`);
  else edits.push(...imported);
  return { content: applyEdits(source, edits), migrated, manual };
}

function stepKind(call: ts.CallExpression): string | undefined {
  const callee = call.expression;
  if (!ts.isPropertyAccessExpression(callee) || !ts.isIdentifier(callee.expression)) return undefined;
  const kind = `${callee.expression.text}.${callee.name.text}`;
  return MIGRATED.has(kind) ? kind : undefined;
}

/** `const RENDER = within('5s')`: a budget the steps name, by the kind of its window. */
type BudgetKind = 'within' | 'throughout';

function namedBudgets(tree: ts.SourceFile): ReadonlyMap<string, BudgetKind> {
  const named = new Map<string, BudgetKind>();
  const visit = (node: ts.Node): void => {
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer !== undefined) {
      const kind = budgetCallKind(node.initializer);
      if (kind !== undefined) named.set(node.name.text, kind);
    }
    ts.forEachChild(node, visit);
  };
  visit(tree);
  return named;
}

function budgetCallKind(node: ts.Node): BudgetKind | undefined {
  if (isCalled(node, 'within')) return 'within';
  return isCalled(node, 'throughout') ? 'throughout' : undefined;
}

function rewriteOf(
  kind: string,
  call: ts.CallExpression,
  tree: ts.SourceFile,
  shown: ReadonlySet<string>,
  budgets: ReadonlyMap<string, BudgetKind>,
): Rewrite | string | undefined {
  const body = bodyArguments(call);
  if (body.length === 0) return undefined;

  switch (kind) {
    case 'Then.SideEffect':
      return sideEffect(body, tree, shown, budgets);
    case 'Then.State':
      return { head: 'Then.Fact', verb: 'holdsIn' };
    case 'Then.OperationRequested':
      return { head: 'Then.Fact', verb: 'requestedIn' };
    case 'Given.State':
      return body.some((node) => budgetOf(node, budgets) !== undefined)
        ? 'a Given.State with a budget: .applyIn takes none, write it by hand'
        : { head: 'Given.State', verb: 'applyIn' };
    default:
      return undefined;
  }
}

/** What a `Then.SideEffect` reads: what a page shows now, nothing new, or what changed. */
function sideEffect(
  body: readonly ts.Expression[],
  tree: ts.SourceFile,
  shown: ReadonlySet<string>,
  budgets: ReadonlyMap<string, BudgetKind>,
): Rewrite | string {
  const [observable, ...rest] = body;
  if (observable === undefined) return { head: 'Then.Fact', verb: 'changedIn' };
  const name = observable.getText(tree);
  const budget = rest.find((node) => budgetOf(node, budgets) !== undefined);
  const window = budget === undefined ? undefined : budgetOf(budget, budgets);
  const marker = rest.find(isAssertMarkerCall);
  const callback = rest.find(isCallback);
  const kept = (node: ts.Node): RewrittenArgument => ({ text: node.getText(tree), from: node });
  // The former head took its budget anywhere after the system; a check takes it right after.
  const ordered = [observable, ...optional(budget, (node) => node), ...rest.filter((node) => node !== budget)];
  const reordered = ordered.some((node, index) => node !== body[index]) ? { args: ordered.map(kept) } : {};

  if (shown.has(name) || BROWSER_SNAPSHOTS.test(name)) {
    if (marker !== undefined && isNone(marker, tree)) {
      return { head: 'Then.Fact', verb: 'holdsIn', args: [kept(observable), ...optional(budget, kept), { text: '(rows) => Asserts.absent(rows)' }], imports: ['Asserts'] };
    }
    if (comparesTheAttachment(marker, callback, tree)) return comparingTheAttachment('holdsIn', observable, budget, kept);
    return { head: 'Then.Fact', verb: 'holdsIn', ...reordered };
  }

  const filter = callback === undefined ? undefined : absenceFilter(callback, tree);
  if ((marker !== undefined && isNone(marker, tree)) || filter !== undefined) {
    const held = window === 'throughout';
    const when: RewrittenArgument = held ? kept(budget) : { text: 'immediately()' };
    return {
      head: 'Then.Fact',
      verb: 'unchangedIn',
      args: [kept(observable), when, ...(filter === undefined ? [] : [{ text: filter, from: callback }])],
      ...(held ? {} : { imports: ['immediately'] }),
      ...(window === 'within'
        ? { note: 'an absence under within passed at the first round: now immediately(), as it played. If the effect may arrive later, write throughout(…)' }
        : {}),
    };
  }

  if (window === 'throughout') {
    return 'a presence held over a window, or an absence a callback asserts in a block: write .changedIn(…, within(…)) or .unchangedIn(…, throughout(…), filter) by hand';
  }
  if (comparesTheAttachment(marker, callback, tree)) return comparingTheAttachment('changedIn', observable, budget, kept);
  return { head: 'Then.Fact', verb: 'changedIn', ...reordered };
}

/** The former head compared the step's DataTable or DocString when nothing else was said, and `matchExpected()` said so. */
function comparesTheAttachment(marker: ts.Node | undefined, callback: ts.Node | undefined, tree: ts.SourceFile): boolean {
  if (callback !== undefined) return false;
  return marker === undefined || (ts.isCallExpression(marker) && /^(Asserts\.)?matchExpected$/.test(marker.expression.getText(tree)));
}

// A check compares only what its callback says: the comparison the former head made is written out.
function comparingTheAttachment(verb: string, observable: ts.Node, budget: ts.Node | undefined, kept: (node: ts.Node) => RewrittenArgument): Rewrite {
  return {
    head: 'Then.Fact',
    verb,
    args: [kept(observable), ...optional(budget, kept), { text: '(rows, { table }) => Asserts.contains(rows, table)' }],
    imports: ['Asserts'],
  };
}

function budgetOf(node: ts.Node, budgets: ReadonlyMap<string, BudgetKind>): BudgetKind | undefined {
  return budgetCallKind(node) ?? (ts.isIdentifier(node) ? budgets.get(node.text) : undefined);
}

function optional<T>(node: ts.Node | undefined, map: (node: ts.Node) => T): T[] {
  return node === undefined ? [] : [map(node)];
}

/** `(delta, { id }) => Asserts.absent(EXPR)`: the filter `(delta, { id }) => EXPR`, as written around it. */
function absenceFilter(callback: ts.ArrowFunction | ts.FunctionExpression, tree: ts.SourceFile): string | undefined {
  if (!ts.isArrowFunction(callback) || ts.isBlock(callback.body)) return undefined;
  const asserted = callback.body;
  if (!ts.isCallExpression(asserted) || asserted.expression.getText(tree) !== 'Asserts.absent' || asserted.arguments.length !== 1) return undefined;
  const [kept] = asserted.arguments;
  const text = tree.getFullText();
  return text.slice(callback.getStart(tree), asserted.getStart(tree)) + (kept?.getText(tree) ?? '') + text.slice(asserted.getEnd(), callback.getEnd());
}

/** The arguments after the phrase and Cucumber's options: what goes in the body. */
function bodyArguments(call: ts.CallExpression): ts.Expression[] {
  return call.arguments.slice(headArguments(call).length);
}

function headArguments(call: ts.CallExpression): ts.Expression[] {
  const [phrase, second] = call.arguments;
  if (phrase === undefined) return [];
  return second !== undefined && isStepOptions(second) ? [phrase, second] : [phrase];
}

/** Cucumber's options, written in place or held by a constant (`const slow = { timeout: 60_000 }`). */
function isStepOptions(node: ts.Node): boolean {
  const options = ts.isIdentifier(node) ? initializerOf(node) : node;
  if (options === undefined || !ts.isObjectLiteralExpression(options)) return false;
  return options.properties.every((property) => property.name !== undefined && ['timeout', 'wrapperOptions'].includes(property.name.getText()));
}

function initializerOf(name: ts.Identifier): ts.Expression | undefined {
  let found: ts.Expression | undefined;
  const visit = (node: ts.Node): void => {
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.name.text === name.text) found = node.initializer;
    if (found === undefined) ts.forEachChild(node, visit);
  };
  visit(name.getSourceFile());
  return found;
}

function isCalled(node: ts.Node, name: string): node is ts.CallExpression {
  return ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === name;
}

function isAssertMarkerCall(node: ts.Node): boolean {
  if (!ts.isCallExpression(node) || node.arguments.length > 0) return false;
  const callee = node.expression.getText();
  return /^(Asserts\.)?(none|matchExpected|visible|hidden)$/.test(callee);
}

function isNone(node: ts.Node, tree: ts.SourceFile): boolean {
  return ts.isCallExpression(node) && /^(Asserts\.)?none$/.test(node.expression.getText(tree));
}

function isCallback(node: ts.Node): node is ts.ArrowFunction | ts.FunctionExpression {
  return ts.isArrowFunction(node) || ts.isFunctionExpression(node);
}

/**
 * The call written again: on its first line when its body started there, the rest as it was; otherwise the head on
 * its line and the body below, each argument on its own line, re-indented under the verb.
 */
function rendered(rewrite: Rewrite, call: ts.CallExpression, tree: ts.SourceFile): string {
  const text = tree.getFullText();
  const typeArguments = call.typeArguments === undefined ? '' : `<${call.typeArguments.map((type) => type.getText(tree)).join(', ')}>`;
  const head = `${rewrite.head}${typeArguments}(${headArguments(call).map((node) => node.getText(tree)).join(', ')})`;
  const body = bodyArguments(call);
  const first = body[0];
  const last = body[body.length - 1];
  if (first === undefined || last === undefined) return head;

  const opening = call.arguments.pos - 1;
  if (lineOf(first.getStart(tree), tree) === lineOf(opening, tree)) {
    const after = text.slice(last.getEnd(), call.getEnd());
    if (rewrite.args === undefined) return `${head}.${rewrite.verb}(${text.slice(first.getStart(tree), call.getEnd())}`;
    return `${head}.${rewrite.verb}(${rewrite.args.map((argument) => argument.text).join(', ')}${after}`;
  }

  const base = indentationOf(call.getStart(tree), tree);
  const inner = `${base}    `;
  const args = rewrite.args ?? body.map((node) => ({ text: node.getText(tree), from: node }));
  const lines = args.map((argument) => [...commentsBefore(argument, tree).map((comment) => inner + comment), inner + reindented(argument, inner.length, tree)].join('\n'));
  return `${head}\n${base}  .${rewrite.verb}(\n${lines.join(',\n')},\n${base}  )`;
}

/** The comments written before an argument, each on its own line: they explain it. */
function commentsBefore(argument: RewrittenArgument, tree: ts.SourceFile): string[] {
  if (argument.from === undefined) return [];
  const text = tree.getFullText();
  return (ts.getLeadingCommentRanges(text, argument.from.getFullStart()) ?? []).map((range) => text.slice(range.pos, range.end));
}

/** An argument's continuation lines, moved as far as its first line moved. */
function reindented(argument: RewrittenArgument, column: number, tree: ts.SourceFile): string {
  if (argument.from === undefined) return argument.text;
  const shift = column - tree.getLineAndCharacterOfPosition(argument.from.getStart(tree)).character;
  return argument.text
    .split('\n')
    .map((line, index) => (index === 0 || line.trim() === '' ? line : shift >= 0 ? ' '.repeat(shift) + line : line.slice(Math.min(-shift, leadingSpaces(line)))))
    .join('\n');
}

function leadingSpaces(line: string): number {
  return line.length - line.trimStart().length;
}

function lineOf(position: number, tree: ts.SourceFile): number {
  return tree.getLineAndCharacterOfPosition(position).line;
}

function indentationOf(position: number, tree: ts.SourceFile): string {
  const { line } = tree.getLineAndCharacterOfPosition(position);
  const lineText = tree.getFullText().slice(tree.getPositionOfLineAndCharacter(line, 0));
  return lineText.slice(0, leadingSpaces(lineText));
}

/**
 * `When.ActorPerforms(phrase).way(…).way(…)`: the first way, single, goes back in the head; the others are its
 * variants, chained by `.via`. A first way laid on its own line moves up to the head, its lines as far as it moved.
 */
function waysInHead(call: ts.CallExpression, tree: ts.SourceFile): Edit[] {
  if (call.expression.getText(tree) !== 'When.ActorPerforms' || bodyArguments(call).length > 0) return [];
  const [first, ...variants] = chainedCalls(call);
  if (first === undefined || first.member.text !== 'way') return [];

  const ownLine = lineOf(first.member.getStart(tree), tree) !== lineOf(call.getEnd(), tree);
  const moved = ownLine ? leadingSpaces(lineTextAt(first.member.getStart(tree), tree)) - leadingSpaces(lineTextAt(call.getStart(tree), tree)) : 0;
  const way = tree
    .getFullText()
    .slice(first.call.arguments.pos, first.call.getEnd())
    .split('\n')
    .map((line, index) => (index === 0 ? line : line.slice(Math.min(moved, leadingSpaces(line)))))
    .join('\n');
  return [
    { start: call.arguments.end, end: first.call.getEnd(), text: `, ${way}` },
    ...variants
      .filter(({ member }) => member.text === 'way')
      .map(({ member }) => ({ start: member.getStart(tree), end: member.getEnd(), text: 'via' })),
  ];
}

interface ChainedCall {
  readonly member: ts.MemberName;
  readonly call: ts.CallExpression;
}

/** The calls chained after a call, in order: `.way(…)`, `.forLegacyScenarios(…)`. */
function chainedCalls(call: ts.CallExpression): ChainedCall[] {
  const chained: ChainedCall[] = [];
  let node: ts.Node = call;
  while (ts.isPropertyAccessExpression(node.parent) && ts.isCallExpression(node.parent.parent) && node.parent.parent.expression === node.parent) {
    chained.push({ member: node.parent.name, call: node.parent.parent });
    node = node.parent.parent;
  }
  return chained;
}

function lineTextAt(position: number, tree: ts.SourceFile): string {
  const { line } = tree.getLineAndCharacterOfPosition(position);
  return tree.getFullText().slice(tree.getPositionOfLineAndCharacter(line, 0)).split('\n')[0] ?? '';
}

/** The names the rewrite writes, added to the library's import where it is missing. */
function importing(names: readonly string[], tree: ts.SourceFile): Edit[] | string {
  if (names.length === 0) return [];
  const declaration = tree.statements.find(
    (statement): statement is ts.ImportDeclaration =>
      ts.isImportDeclaration(statement) && ts.isStringLiteral(statement.moduleSpecifier) && statement.moduleSpecifier.text === LIBRARY,
  );
  const bindings = declaration?.importClause?.namedBindings;
  if (bindings === undefined || !ts.isNamedImports(bindings)) return `${names.join(', ')} written: import it from ${LIBRARY}`;

  const present = new Set(bindings.elements.map((element) => element.name.text));
  return names.filter((name) => !present.has(name)).map((name) => insertion(name, bindings, tree));
}

/** In alphabetical order, ignoring case, on the line of the name it goes before. */
function insertion(name: string, bindings: ts.NamedImports, tree: ts.SourceFile): Edit {
  const elements = bindings.elements;
  const next = elements.find((element) => element.name.text.toLowerCase() > name.toLowerCase());
  if (next !== undefined) return { start: next.getStart(tree), end: next.getStart(tree), text: `${name}, ` };
  const last = elements[elements.length - 1];
  const at = last === undefined ? bindings.getStart(tree) + 1 : last.getEnd();
  return { start: at, end: at, text: last === undefined ? ` ${name} ` : `, ${name}` };
}

function applyEdits(source: string, edits: readonly Edit[]): string {
  return [...edits].sort((a, b) => b.start - a.start).reduce((text, edit) => text.slice(0, edit.start) + edit.text + text.slice(edit.end), source);
}
