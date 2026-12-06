import ts from 'typescript';
import { assertionReferencesOf, assertsImportsOf, type AssertionReference } from './assertion-references';
import { readsItsArguments, translationOf, type CarriedChecks, type Outcome } from './assertion-translations';
import { cutting, parsed, specifiersRemoved, type Cut } from './source-cuts';

export interface Rewrite {
  readonly line: number;
  readonly verb: string;
}

export interface Report {
  readonly line: number;
  readonly reason: string;
}

export interface RewrittenFile {
  readonly source: string;
  readonly rewrites: readonly Rewrite[];
  readonly reports: readonly Report[];
}

interface Placed {
  readonly reference: AssertionReference;
  readonly line: number;
  readonly outcome: Outcome;
}

export function rewrittenAssertions(file: ts.SourceFile, checker: ts.TypeChecker): RewrittenFile {
  const references = assertionReferencesOf(file, checker);
  const calls = references.flatMap(({ call }) => (call === undefined ? [] : [call]));
  const placed = references.map((reference) => ({ reference, line: lineOf(reference.reference), outcome: outcomeOf(reference, calls, checker) }));
  const checks = placed.flatMap(({ outcome }) => ('cut' in outcome ? [outcome.cut] : []));
  const imports = checks.length === 0 ? { cuts: [], reports: [] } : importsNoLongerRead(file, checker, placed);
  return {
    source: cutting(file.text, [...checks, ...imports.cuts]),
    rewrites: placed.flatMap(({ line, outcome }) => ('verb' in outcome ? [{ line, verb: outcome.verb }] : [])),
    reports: [...placed.flatMap(({ line, outcome }) => ('reason' in outcome ? [{ line, reason: outcome.reason }] : [])), ...imports.reports],
  };
}

function lineOf(node: ts.Node): number {
  return node.getSourceFile().getLineAndCharacterOfPosition(node.getStart()).line + 1;
}

function outcomeOf({ reference, method, call }: AssertionReference, calls: readonly ts.CallExpression[], checker: ts.TypeChecker): Outcome {
  const name = reference.getText();
  if (method === undefined) return { reason: `${name} is read otherwise than by a method call` };
  const translation = translationOf(method);
  if (translation === undefined || call === undefined) return { reason: `${name}.${method} is unknown to the rule` };
  if (!readsItsArguments(method, call)) return { reason: `${name}.${method} is given arguments the rule does not read` };
  const refusal = refusalOfTheCall(call, calls);
  if (refusal !== undefined) return { reason: refusal };
  const first = call.arguments[0]!;
  const outcome = translation(call, { carried: carriedChecks(first, checker), checker });
  return losesComments(call, outcome) ? { reason: 'a comment stands around the arguments, and the rewrite would lose it' } : outcome;
}

function refusalOfTheCall(call: ts.CallExpression, calls: readonly ts.CallExpression[]): string | undefined {
  if (calls.some((other) => other !== call && (encloses(other, call) || encloses(call, other)))) return 'an assertion written inside another, left to the author';
  const callback = ts.findAncestor(call, isCallbackOfThen);
  if (callback === undefined) return 'Asserts is called outside the callback given to a Then';
  if (namesAlong((callback.parent as ts.CallExpression).expression).includes('not')) {
    return 'the callback of a not selects and verifies nothing, and Asserts there is left to the author';
  }
  return refusalOfTheFirst(call.arguments[0]!);
}

function encloses(outer: ts.Node, inner: ts.Node): boolean {
  return outer.getStart() <= inner.getStart() && inner.getEnd() <= outer.getEnd();
}

function isCallbackOfThen(node: ts.Node): boolean {
  if (!(ts.isArrowFunction(node) || ts.isFunctionExpression(node)) || !ts.isCallExpression(node.parent) || !node.parent.arguments.includes(node)) return false;
  const names = namesAlong(node.parent.expression);
  return names[0] === 'Then' || names[1] === 'Then';
}

function namesAlong(expression: ts.Expression): string[] {
  if (ts.isIdentifier(expression)) return [expression.text];
  if (ts.isPropertyAccessExpression(expression)) return [...namesAlong(expression.expression), expression.name.text];
  if (ts.isCallExpression(expression) || ts.isNonNullExpression(expression)) return namesAlong(expression.expression);
  return [];
}

// Written so, the first argument says what only the author can tell: a key kept or not, a list made by hand, a part
// that may be missing and would leave nothing verified.
function refusalOfTheFirst(first: ts.Expression): string | undefined {
  if (ts.isBinaryExpression(first) && [ts.SyntaxKind.QuestionQuestionToken, ts.SyntaxKind.BarBarToken].includes(first.operatorToken.kind)) {
    return `${first.getText()} is a fallback: what was read or nothing, which only the author can tell apart`;
  }
  if (ts.isArrayLiteralExpression(first)) return `${first.getText()} is an array written in place, which carries no should`;
  if (hasOptionalChain(first)) return `${first.getText()} reads by an optional chain, and should after it would verify nothing when a part is missing`;
  return undefined;
}

function hasOptionalChain(node: ts.Node): boolean {
  if (ts.isFunctionLike(node)) return false;
  const isOptional = (ts.isPropertyAccessExpression(node) || ts.isElementAccessExpression(node) || ts.isCallExpression(node)) && node.questionDotToken !== undefined;
  return isOptional || node.getChildren().some(hasOptionalChain);
}

function carriedChecks(first: ts.Expression, checker: ts.TypeChecker): CarriedChecks {
  const type = checker.getTypeAtLocation(first);
  const should = checker.getPropertyOfType(type, 'should');
  const verbs = should === undefined ? [] : checker.getPropertiesOfType(checker.getTypeOfSymbolAtLocation(should, first)).map((verb) => verb.name);
  return { verbs: new Set(verbs), selectsByWhere: checker.getPropertyOfType(type, 'where') !== undefined };
}

function losesComments(call: ts.CallExpression, outcome: Outcome): boolean {
  if (!('cut' in outcome)) return false;
  const rewritten = parsed(outcome.cut.replacement!, call.getSourceFile().fileName);
  return commentsWithin(call, call.getStart()) > commentsWithin(rewritten, 0);
}

function commentsWithin(node: ts.Node, from: number): number {
  const text = node.getSourceFile().text;
  const ranges = tokensOf(node).flatMap((token) => [...(ts.getLeadingCommentRanges(text, token.pos) ?? []), ...(ts.getTrailingCommentRanges(text, token.pos) ?? [])]);
  return new Set(ranges.filter((range) => range.pos >= from).map((range) => range.pos)).size;
}

function tokensOf(node: ts.Node): ts.Node[] {
  if (ts.isJSDoc(node)) return [];
  const children = node.getChildren();
  return children.length === 0 ? [node] : children.flatMap(tokensOf);
}

function importsNoLongerRead(file: ts.SourceFile, checker: ts.TypeChecker, placed: readonly Placed[]): { cuts: Cut[]; reports: Report[] } {
  const stillRead = new Set(placed.flatMap(({ reference, outcome }) => ('reason' in outcome && ts.isIdentifier(reference.reference) ? [reference.reference.text] : [])));
  const unread = assertsImportsOf(file, checker).filter(({ specifier }) => !stillRead.has(specifier.name.text));
  const cuts = unread.flatMap(({ declaration, specifier }) => specifiersRemoved(declaration, new Set([specifier])));
  // A cut that would take a comment with it is left: the comment may say more than the name it stands by.
  const besideAComment = (cut: Cut): boolean => /\/\/|\/\*/.test(file.text.slice(cut.from, cut.to));
  return {
    cuts: cuts.filter((cut) => !besideAComment(cut)),
    reports: cuts
      .filter(besideAComment)
      .map((cut) => ({ line: file.getLineAndCharacterOfPosition(cut.from).line + 1, reason: 'the import of Asserts is left: a comment stands beside it' })),
  };
}
