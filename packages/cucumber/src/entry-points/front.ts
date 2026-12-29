import { frontActors, type Actors as BackActors } from '../index';
import type { FrontAnonymousActor, FrontHumanActor } from '../runtime/actors/front-actors';

export type { FrontHumanActor as HumanActor } from '../runtime/actors/front-actors';

// Taken from the index, which the build leaves outside this bundle: a second copy of the classes would be unknown to it.
// Typed by what the index publishes: an inferred type would move the interfaces a suite augments out of its declarations.
export const Actors: {
  /** A person using the application through its screens. Extend it for each of your user types. */
  readonly Human: typeof FrontHumanActor;
  /** A signed-out visitor, with no credentials. It cannot be extended. */
  readonly Anonymous: typeof FrontAnonymousActor;
  /** Creates the actor a `Given.Actor` callback returns, from `actorName` and `actorType`. */
  readonly create: typeof BackActors.create;
} = frontActors;
