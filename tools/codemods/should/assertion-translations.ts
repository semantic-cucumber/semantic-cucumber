import ts from 'typescript';
import type { Cut } from './source-cuts';

export type Outcome = { readonly cut: Cut; readonly verb: string } | { readonly reason: string };

export interface CarriedChecks {
  readonly verbs: ReadonlySet<string>;
  readonly selectsByWhere: boolean;
}

export interface TranslationContext {
  readonly carried: CarriedChecks;
  readonly checker: ts.TypeChecker;
}

type Translation = (call: ts.CallExpression, context: TranslationContext) => Outcome;

const ARGUMENTS_READ: Readonly<Record<string, readonly number[]>> = {
  contains: [2],
  exactly: [2],
  every: [2],
  count: [2, 3],
  present: [1],
  absent: [1],
  flipped: [2],
};

const TRANSLATIONS: Readonly<Record<string, Translation>> = {
  contains: containsTranslated,
  exactly: (call, { carried }) => carriedCheck(call, carried, 'containExactly', expectedValuesText(call)),
  every: (call, { carried }) => carriedCheck(call, carried, 'allMatch', expectedValuesText(call)),
  present: (call, { carried }) => carriedCheck(call, carried, 'haveAtLeast', '1'),
  absent: (call, { carried }) => carriedCheck(call, carried, 'beEmpty', ''),
  count: countTranslated,
  flipped: flipTranslated,
};

export function translationOf(method: string): Translation | undefined {
  return Object.hasOwn(TRANSLATIONS, method) ? TRANSLATIONS[method] : undefined;
}

export function readsItsArguments(method: string, call: ts.CallExpression): boolean {
  const counts = Object.hasOwn(ARGUMENTS_READ, method) ? ARGUMENTS_READ[method]! : [];
  return counts.includes(call.arguments.length) && !call.arguments.some(ts.isSpreadElement);
}

function carriesNo(call: ts.CallExpression, verbs: string): Outcome {
  return { reason: `${call.arguments[0]!.getText()} carries no should with ${verbs}` };
}

function carriedCheck(call: ts.CallExpression, carried: CarriedChecks, verb: string, argumentsText: string): Outcome {
  return carried.verbs.has(verb) ? checkWritten(call, verb, argumentsText) : carriesNo(call, verb);
}

function checkWritten(call: ts.CallExpression, verb: string, argumentsText: string, selection = ''): Outcome {
  return { verb, cut: { from: call.getStart(), to: call.getEnd(), replacement: `${receiverText(call.arguments[0]!)}${selection}.should.${verb}(${argumentsText})` } };
}

// What binds less tightly than a member access would otherwise lend it `.should`, a cast or a condition for instance.
function receiverText(first: ts.Expression): string {
  const bindsAsAMember =
    ts.isIdentifier(first) ||
    ts.isPropertyAccessExpression(first) ||
    ts.isElementAccessExpression(first) ||
    ts.isCallExpression(first) ||
    ts.isParenthesizedExpression(first) ||
    ts.isNonNullExpression(first);
  return bindsAsAMember ? first.getText() : `(${first.getText()})`;
}

function expectedValuesText(call: ts.CallExpression): string {
  return call.getSourceFile().text.slice(call.arguments[1]!.getStart(), call.arguments.at(-1)!.getEnd());
}

// contains passed on an empty list, which contain refuses as a check that verifies nothing.
function containsTranslated(call: ts.CallExpression, { carried, checker }: TranslationContext): Outcome {
  const expected = call.arguments[1]!;
  if (ts.isArrayLiteralExpression(expected) && expected.elements.length === 0) return { reason: 'the expected list is empty: contains passed on it, contain refuses it' };
  if (!ts.isArrayLiteralExpression(expected) && !ts.isObjectLiteralExpression(expected) && mayBeAList(checker.getTypeAtLocation(expected), checker)) {
    return { reason: `${expected.getText()} is a list that may be empty: contains passed on it, contain refuses it` };
  }
  if (carried.verbs.has('contain')) return checkWritten(call, 'contain', expectedValuesText(call));
  if (!carried.verbs.has('match')) return carriesNo(call, 'contain nor match');
  if (!ts.isObjectLiteralExpression(expected)) return { reason: `match takes one object written in place, and ${expected.getText()} is not one` };
  return checkWritten(call, 'match', expectedValuesText(call));
}

function mayBeAList(type: ts.Type, checker: ts.TypeChecker): boolean {
  if (type.flags & (ts.TypeFlags.Any | ts.TypeFlags.Unknown)) return true;
  if (type.isUnion()) return type.types.some((member) => mayBeAList(member, checker));
  return checker.isArrayType(type) || checker.isTupleType(type);
}

// count counted every element when where was undefined, where a selection by undefined keeps none.
function countTranslated(call: ts.CallExpression, { carried, checker }: TranslationContext): Outcome {
  const options = call.arguments[2];
  if (options === undefined) return carriedCheck(call, carried, 'haveCount', call.arguments[1]!.getText());
  const where = fieldsOf(options, ['where'])?.get('where');
  if (where === undefined) return { reason: 'count is given options other than where, or options not written in place' };
  if (!ts.isObjectLiteralExpression(where) && mayBeUndefined(checker.getTypeAtLocation(where))) {
    return { reason: `where ${where.getText()} may be undefined, and count counted every element then` };
  }
  if (!carried.selectsByWhere) return { reason: `${call.arguments[0]!.getText()} has no where to select by` };
  if (!carried.verbs.has('haveCount')) return carriesNo(call, 'haveCount');
  return checkWritten(call, 'haveCount', call.arguments[1]!.getText(), `.where(${where.getText()})`);
}

function mayBeUndefined(type: ts.Type): boolean {
  if (type.flags & (ts.TypeFlags.Any | ts.TypeFlags.Unknown | ts.TypeFlags.Undefined | ts.TypeFlags.Null | ts.TypeFlags.Void)) return true;
  return type.isUnion() && type.types.some(mayBeUndefined);
}

// flipped looked for one change whose row before carries where and from, and whose row after carries to.
function flipTranslated(call: ts.CallExpression, { carried }: TranslationContext): Outcome {
  const fields = fieldsOf(call.arguments[1]!, ['where', 'from', 'to']);
  const from = fields?.get('from');
  const to = fields?.get('to');
  if (from === undefined || to === undefined) return { reason: 'the expectation of flipped is no object literal of where, from and to' };
  const where = fields!.get('where');
  const before = where === undefined ? from.getText() : mergedObjectsText(where, from);
  return carriedCheck(call, carried, 'contain', `{ before: ${before}, after: ${to.getText()} }`);
}

// from came last in flipped, so a field it shares with where takes its value.
function mergedObjectsText(where: ts.Expression, from: ts.Expression): string {
  const namedByFrom = new Set(ts.isObjectLiteralExpression(from) ? from.properties.map(propertyNameOf) : []);
  const whereParts = ts.isObjectLiteralExpression(where)
    ? where.properties.filter((property) => !namedByFrom.has(propertyNameOf(property))).map((property) => property.getText())
    : [`...${where.getText()}`];
  const fromParts = ts.isObjectLiteralExpression(from) ? from.properties.map((property) => property.getText()) : [`...${from.getText()}`];
  return `{ ${[...whereParts, ...fromParts].join(', ')} }`;
}

function propertyNameOf(property: ts.ObjectLiteralElementLike): string | undefined {
  const name = property.name;
  return name !== undefined && (ts.isIdentifier(name) || ts.isStringLiteral(name)) ? name.text : undefined;
}

function fieldsOf(expression: ts.Expression, known: readonly string[]): ReadonlyMap<string, ts.Expression> | undefined {
  if (!ts.isObjectLiteralExpression(expression)) return undefined;
  const fields = expression.properties.map(fieldOf);
  if (fields.some((field) => field === undefined || !known.includes(field[0]))) return undefined;
  return new Map(fields as [string, ts.Expression][]);
}

function fieldOf(property: ts.ObjectLiteralElementLike): [string, ts.Expression] | undefined {
  if (ts.isShorthandPropertyAssignment(property)) return [property.name.text, property.name];
  if (ts.isPropertyAssignment(property) && ts.isIdentifier(property.name)) return [property.name.text, property.initializer];
  return undefined;
}
