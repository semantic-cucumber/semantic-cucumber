import ts from 'typescript';
import { cutting, identifiersOf, importsNoLongerRead, parsed } from './source-cuts';

// `holdsIn` is left out: under it the browser hands a value it keeps, whose type the author may write.
const VERBS_THAT_GIVE_THE_TYPE = new Set(['changedIn', 'createdIn', 'updatedIn', 'removedFrom', 'requested', 'sent', 'shown', 'appears', 'disappears']);

/** A verb gives its callback what it read, typed: an annotation written on it would refuse the type the verb now gives. */
export function withoutReadingAnnotations(source: string, fileName = 'steps.ts'): string {
  const annotated = readingsOf(parsed(source, fileName)).filter((reading) => reading.type !== undefined);
  const named = new Set(annotated.flatMap((reading) => identifiersOf(reading.type!)));
  const withoutAnnotations = cutting(source, annotated.map((reading) => ({ from: reading.name.getEnd(), to: reading.type!.getEnd() })));
  return cutting(withoutAnnotations, importsNoLongerRead(parsed(withoutAnnotations, fileName), named));
}

function readingsOf(node: ts.Node): ts.ParameterDeclaration[] {
  const below = node.getChildren().flatMap(readingsOf);
  const reading = isCheckOfAVerb(node) ? firstParameterOf(node.arguments.at(-1)) : undefined;
  return reading === undefined ? below : [...below, reading];
}

function isCheckOfAVerb(node: ts.Node): node is ts.CallExpression {
  return ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression) && VERBS_THAT_GIVE_THE_TYPE.has(node.expression.name.text);
}

function firstParameterOf(callback: ts.Expression | undefined): ts.ParameterDeclaration | undefined {
  if (callback === undefined || !(ts.isArrowFunction(callback) || ts.isFunctionExpression(callback))) return undefined;
  // `this` written first names the world of the function, and is no parameter it receives.
  return callback.parameters.find((parameter) => parameter.name.getText() !== 'this');
}
