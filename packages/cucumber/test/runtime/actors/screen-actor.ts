import { FrontHumanActor } from '../../../src/runtime/actors/front-actors';
import type { UIActor } from '../../../src/runtime/actors/actor-acts';

/** The actor as a step of gestures gives it: its class keeps the gestures for itself. */
export function makingGestures<A extends FrontHumanActor>(actor: A): UIActor<A> {
  return actor as UIActor<A>;
}

export function screenActor(type = 'customer'): UIActor {
  return makingGestures(new FrontHumanActor(type, type));
}
