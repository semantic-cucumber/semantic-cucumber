import ts from 'typescript';

/**
 * D15 of 192: a stub's params leave the verb for `.whenParams(…)`. `op.succeeds(where, body)` becomes
 * `op.whenParams(where).succeeds(body)`, a lone `undefined` body dropped; `after(write, where)` becomes
 * `after(write.whenParams(where))`. Decided by the number and the kind of the arguments only: a call whose form
 * the syntax cannot tell is left to a person, and the compiler names whatever is left.
 */

export interface Migration {
  readonly content: string;
  readonly migrated: number;
  readonly manual: readonly string[];
}

interface Edit {
  readonly start: number;
  readonly end: number;
  readonly text: string;
}

type Split = { readonly params: ts.Expression; readonly rest: readonly ts.Expression[] } | 'none' | 'unsure';

export function migrateWhenParams(source: string, file = 'steps.ts'): Migration {
  let content = source;
  let migrated = 0;
  // Keyed by where the call starts, which no pass moves: rewritten inside, a call still reads otherwise at the next one.
  const manual = new Map<number, string>();
  for (;;) {
    const pass = editsOf(content, file);
    for (const { start, text } of pass.manual) if (!manual.has(start)) manual.set(start, text);
    // A call in the arguments or the receiver of another one is rewritten first, the outer one at the next pass.
    const innermost = pass.edits.filter((edit) => !pass.edits.some((other) => other !== edit && other.start >= edit.start && other.end <= edit.end));
    if (innermost.length === 0) break;
    for (const edit of [...innermost].sort((x, y) => y.start - x.start)) content = content.slice(0, edit.start) + edit.text + content.slice(edit.end);
    migrated += innermost.length;
  }
  return { content, migrated, manual: [...manual.values()] };
}

function editsOf(source: string, file: string): { readonly edits: readonly Edit[]; readonly manual: readonly { readonly start: number; readonly text: string }[] } {
  const tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, /\.(tsx|jsx)$/.test(file) ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const edits: Edit[] = [];
  const manual: { start: number; text: string }[] = [];
  const where = (node: ts.Node) => `${file}:${tree.getLineAndCharacterOfPosition(node.getStart(tree)).line + 1}`;
  const visit = (node: ts.Node): void => {
    if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression) && !followsParams(node.expression)) {
      const split = splitOf(node.expression.name.text, node.arguments);
      if (split === 'unsure') manual.push({ start: node.getStart(tree), text: `${where(node)}  ${node.getText(tree).split('\n')[0]}` });
      else if (split !== 'none') edits.push(rewritten(node, node.expression, split, tree));
    }
    ts.forEachChild(node, visit);
  };
  visit(tree);
  return { edits, manual };
}

// A verb already behind `.whenParams(…)` takes no params: read again at the next pass, it would look like a former form.
function followsParams(callee: ts.PropertyAccessExpression): boolean {
  const receiver = callee.expression;
  return ts.isCallExpression(receiver) && ts.isPropertyAccessExpression(receiver.expression) && receiver.expression.name.text === 'whenParams';
}

function splitOf(verb: string, args: ts.NodeArray<ts.Expression>): Split {
  switch (verb) {
    case 'succeeds':
      return args.length === 2 ? { params: args[0]!, rest: isUndefined(args[1]!) ? [] : [args[1]!] } : 'none';
    case 'merges':
      if (args.length !== 2) return 'none';
      return isUndefined(args[1]!) ? 'unsure' : { params: args[0]!, rest: [args[1]!] };
    case 'succeedsWithFile':
      if (args.length === 0 || isStringLike(args[0]!)) return 'none';
      if (ts.isObjectLiteralExpression(args[0]!) || args.length === 3) return { params: args[0]!, rest: args.slice(1) };
      return args.length === 1 ? 'none' : 'unsure';
    case 'failsWith':
      if (args.length === 0 || ts.isNumericLiteral(args[0]!)) return 'none';
      if (ts.isObjectLiteralExpression(args[0]!) || args.length === 3) return { params: args[0]!, rest: withoutTrailingUndefined(args.slice(1)) };
      if (args.length === 2 && ts.isNumericLiteral(args[1]!)) return { params: args[0]!, rest: [args[1]!] };
      return args.length === 1 ? 'none' : 'unsure';
    case 'unknownResource':
    case 'unavailable':
      return args.length === 1 ? { params: args[0]!, rest: [] } : 'none';
    case 'after':
      return args.length === 2 ? { params: args[1]!, rest: [args[0]!] } : 'none';
    default:
      return 'none';
  }
}

function rewritten(call: ts.CallExpression, callee: ts.PropertyAccessExpression, split: Exclude<Split, 'none' | 'unsure'>, tree: ts.SourceFile): Edit {
  const receiver = callee.expression.getText(tree);
  const verb = callee.name.text;
  const params = split.params.getText(tree);
  const text =
    verb === 'after'
      ? `${receiver}.after(${split.rest[0]!.getText(tree)}${isUndefined(split.params) ? '' : `.whenParams(${params})`})`
      : isUndefined(split.params)
        ? `${receiver}.${verb}(${argumentsText(split.rest, tree)})`
        : `${receiver}.whenParams(${params}).${verb}(${argumentsText(split.rest, tree)})`;
  return { start: call.getStart(tree), end: call.getEnd(), text };
}

// The arguments as written, their layout kept: only the params leave the call.
function argumentsText(rest: readonly ts.Expression[], tree: ts.SourceFile): string {
  if (rest.length === 0) return '';
  return tree.text.slice(rest[0]!.getStart(tree), rest[rest.length - 1]!.getEnd());
}

function withoutTrailingUndefined(args: readonly ts.Expression[]): readonly ts.Expression[] {
  return args.length > 0 && isUndefined(args[args.length - 1]!) ? args.slice(0, -1) : args;
}

function isUndefined(node: ts.Expression): boolean {
  return ts.isIdentifier(node) && node.text === 'undefined';
}

function isStringLike(node: ts.Expression): boolean {
  return ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node) || ts.isTemplateExpression(node);
}
