import type { ActionDeclaration } from '../declarations/actions';
import type { ActorCall } from '../phrases/actor-calls';
import type { StepDeclaration } from '../declarations/step-declarations';
import { phraseSlots } from '../phrases/matcher';

export const MISPLACED_ACT_CAUSES = ['performsAmongGestures', 'gestureAmongUseCases', 'performsInScreenExec', 'performsOutsideItsWhen', 'resultOutsideAFact'] as const;

type MisplacedActCause = (typeof MISPLACED_ACT_CAUSES)[number];

export interface MisplacedAct {
  readonly file: string;
  readonly line: number;
  readonly cause: MisplacedActCause;
  /** The phrase of the step, or the description of the use case. */
  readonly action: string;
  readonly expression: string;
}

/** Acts written in a step that is not theirs, or in an exec: types miss a cast or plain JavaScript, the source tells both. */
export function misplacedActs(
  declarations: readonly StepDeclaration[],
  actionsByFile: readonly { readonly file: string; readonly actions: readonly ActionDeclaration[] }[],
  isActorType: (typeName: string | undefined) => boolean,
): MisplacedAct[] {
  return [...declarations.flatMap((declaration) => inStep(declaration, isActorType)), ...actionsByFile.flatMap(inScreenExecs)];
}

function inStep(declaration: StepDeclaration, isActorType: (typeName: string | undefined) => boolean): MisplacedAct[] {
  const { pattern, operation, actorCalls, file, line, source } = declaration;
  if (actorCalls === undefined || typeof pattern !== 'string') return [];
  const actors = new Set(phraseSlots(pattern).flatMap((slot) => (isActorType(slot.typeName) ? [slot.name] : [])));
  for (const { placeholder, member } of actorCalls) {
    const cause = actors.has(placeholder) ? causeOf(member, operation) : undefined;
    if (cause !== undefined) return [{ file, line, cause, action: source, expression: `${placeholder}.${member}` }];
  }
  return [];
}

function causeOf(member: ActorCall['member'], operation: StepDeclaration['operation']): MisplacedActCause | undefined {
  if (member === 'resultOf') return 'resultOutsideAFact';
  if (member === 'performs') return causeOfPerforms(operation);
  return operation === 'ActorPerforms' ? 'gestureAmongUseCases' : undefined;
}

function causeOfPerforms(operation: StepDeclaration['operation']): MisplacedActCause | undefined {
  if (operation === 'ActorPerforms') return undefined;
  return operation === 'ActorInteractsWithUI' ? 'performsAmongGestures' : 'performsOutsideItsWhen';
}

function inScreenExecs({ file, actions }: { readonly file: string; readonly actions: readonly ActionDeclaration[] }): MisplacedAct[] {
  return actions.flatMap(({ description, ui }) => {
    const expression = ui?.performed?.[0];
    if (ui === undefined || expression === undefined) return [];
    return [{ file, line: ui.line, cause: expression.endsWith('.resultOf') ? 'resultOutsideAFact' : 'performsInScreenExec', action: description, expression }];
  });
}
