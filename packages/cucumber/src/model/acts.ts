import { ACTS_OF_AN_ACTOR, isActorsAct } from '../vocabulary/steps/convention';

/** A step as the scenario writes it, enough to tell an act. */
export interface ActStep {
  readonly text: string;
  readonly line?: number;
  readonly role: string | undefined;
  readonly operation?: string;
  /** The use case constant the step's body performs, when it plays one. */
  readonly performs?: string;
}

const ACT_OPERATIONS: ReadonlySet<string> = new Set([...ACTS_OF_AN_ACTOR, 'MessageReceived']);

/**
 * The acts a scenario plays, in the order written: each When of an actor and each `When.MessageReceived`, the same
 * use case twice counting twice. A `Given` is never one, even when it replays a use case to set its state. On a front,
 * a step made of gestures is one only beside a step that performs a use case of the screen: its effects would go to
 * that use case. Alone, gestures are an interaction limited to the screen; before an event, they open the page the
 * event reaches.
 */
export function actsOf<Step extends ActStep>(scenario: { readonly gherkin?: readonly Step[] }, corpus: { readonly front: boolean } = { front: false }): readonly Step[] {
  const played = (scenario.gherkin ?? []).filter((step) => step.role === 'action' && step.operation !== undefined && ACT_OPERATIONS.has(step.operation));
  if (!corpus.front) return played;
  const besideAUseCase = played.some((step) => step.performs !== undefined);
  return played.filter((step) => step.operation === 'MessageReceived' || step.performs !== undefined || besideAUseCase);
}

/** On a front, the step made of gestures that a use case beside it makes an act: where a scenario of several acts errs. */
export function gesturesBesideAUseCase<Step extends ActStep>(scenario: { readonly gherkin?: readonly Step[] }, corpus: { readonly front: boolean }): Step | undefined {
  const acts = actsOf(scenario, corpus);
  return corpus.front ? acts.find((step) => isActorsAct(step.operation) && step.performs === undefined) : undefined;
}

export function playsSeveralActs(scenario: { readonly gherkin?: readonly ActStep[] }, corpus: { readonly front: boolean }): boolean {
  return actsOf(scenario, corpus).length > 1;
}
