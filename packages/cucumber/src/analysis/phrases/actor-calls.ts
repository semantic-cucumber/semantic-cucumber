import { isActorsAct, type SemanticOperation } from '../../vocabulary/steps/convention';
import { SCREEN_GESTURES, type ScreenGesture } from '../../vocabulary/steps/screen-gestures';
import { splitTopLevel } from '../sources/constant-values';
import { blankCommentsAndStrings } from '../sources/source-text';
import { IDENT, namesBoundBy, splitParameters } from '../declarations/actions';

export interface ActorCall {
  /** The placeholder the call is made on, the name the callback gives it undone. */
  readonly placeholder: string;
  readonly member: ScreenGesture | 'performs' | 'resultOf';
}

/** Who acts in the body of a When, and what the body of a step calls on those it was given. */
export function actingIn(operation: SemanticOperation | undefined, body: string): { performer?: string; actorCalls?: readonly ActorCall[] } {
  const performer = actorActingIn(operation, body);
  const actorCalls = actorCallsIn(body, membersToFind(operation));
  return { ...(performer === undefined ? {} : { performer }), ...(actorCalls.length === 0 ? {} : { actorCalls }) };
}

function actorActingIn(operation: SemanticOperation | undefined, body: string): string | undefined {
  if (operation === 'ActorInteractsWithUI') return actorCallsIn(body, SCREEN_GESTURES)[0]?.placeholder;
  return operation === 'ActorPerforms' ? performerIn(body) : undefined;
}

/** Who acts, read without running: the placeholder named before `.performs(`. */
function performerIn(body: string): string | undefined {
  return new RegExp(String.raw`(${IDENT})\s*\.performs\s*\(`, 'u').exec(body)?.[1];
}

/** What the body of a step may call where it should not: a check of a `Then.Fact` alone reads a result. */
function membersToFind(operation: SemanticOperation | undefined): readonly ActorCall['member'][] {
  if (operation === undefined) return [];
  if (isActorsAct(operation)) return [...SCREEN_GESTURES, 'performs', 'resultOf'];
  return operation === 'Fact' ? ['performs'] : ['performs', 'resultOf'];
}

// `db.select(…)` or `page.open(…)` read like a gesture: among the calls, only one on what the callback was given counts.
function actorCallsIn(body: string, members: readonly ActorCall['member'][]): ActorCall[] {
  if (members.length === 0) return [];
  const code = blankCommentsAndStrings(body);
  const given = placeholdersGivenTo(code);
  const parameters = undestructuredParametersOf(code);
  const redeclared = new Set([...variablesOf(code), ...parameters.map(({ name }) => name)]);
  const wholeNames = new Set(parameters.flatMap(({ name, ofTheStep }) => (ofTheStep ? [name] : [])));
  const call = new RegExp(String.raw`(?<![\p{L}\p{N}_$.])(?:(${IDENT})\s*\??\.\s*)?(${IDENT})\s*\??\.\s*(${members.join('|')})\s*(?:<[^()]*>)?\(`, 'gu');
  return [...code.matchAll(call)].flatMap(([, owner, receiver, member]) => {
    const placeholder = owner === undefined ? (redeclared.has(receiver!) ? undefined : given.get(receiver!)) : wholeNames.has(owner) ? receiver : undefined;
    return placeholder === undefined ? [] : [{ placeholder, member: member as ActorCall['member'] }];
  });
}

function variablesOf(code: string): string[] {
  return [...code.matchAll(new RegExp(String.raw`\b(?:const|let|var)\s+(${IDENT})`, 'gu'))].map((variable) => variable[1]!);
}

interface UndestructuredParameter {
  readonly name: string;
  /** Whether its arrow is a callback of the step itself, `(result, named) =>`, not one nested in it, `rows.map((row) => …)`. */
  readonly ofTheStep: boolean;
}

function undestructuredParametersOf(code: string): UndestructuredParameter[] {
  const arrows = code.matchAll(new RegExp(String.raw`(?:\(([^()]*)\)\s*(?::[^=(){}]*)?|(?<![\p{L}\p{N}_$.)])(${IDENT})\s*)=>`, 'gu'));
  return [...arrows].flatMap((arrow) => {
    const ofTheStep = depthAt(code, arrow.index) === 0;
    const written = splitParameters(arrow[1] ?? arrow[2]!).filter((parameter) => !parameter.trim().startsWith('{'));
    return written.flatMap(namesBoundBy).map((name) => ({ name, ofTheStep }));
  });
}

/** How deep a position sits, the arguments of each call of the step chain being at zero. */
function depthAt(code: string, position: number): number {
  const brackets = [...code.slice(0, position)];
  return brackets.filter((char) => '([{'.includes(char)).length - brackets.filter((char) => ')]}'.includes(char)).length;
}

/** The placeholder behind each name a callback destructures: `({ agent: supervisor }) => …` gives supervisor → agent. */
function placeholdersGivenTo(body: string): ReadonlyMap<string, string> {
  const destructured = new RegExp(String.raw`(?:[(,]|\b(?:const|let)\s)\s*\{([^{}]*)\}\s*(?::\s*\{[^{}]*\})?\s*(?:=(?!>)|(?:,[^()]*)?\)\s*(?:=>|\{))`, 'gu');
  const bindings = [...body.matchAll(destructured)].flatMap((callback) => splitTopLevel(callback[1]!));
  return new Map(
    bindings.map((binding) => {
      const [placeholder = '', local = placeholder] = binding.split(':').map((part) => part.trim());
      return [local, placeholder];
    }),
  );
}
