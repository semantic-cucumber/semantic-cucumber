import { Given, initSemantics } from '../../src/index';
import { Actors, type HumanActor } from '../../src/entry-points/front';
import type { Same } from './same';

/** Compiled, never run: what a front writes to declare who uses its screens. */
class Shopper extends Actors.Human {
  readonly loyaltyPoints: number = 0;
}

export const thePersonIsItsClass: Same<InstanceType<typeof Actors.Human>, HumanActor> = true;

initSemantics({ actors: { shopper: Shopper, visitor: Actors.Anonymous } });
Given.Actor('{actorName} is a {actorType}', ({ actorName, actorType }) => Actors.create(actorName, actorType));

// @ts-expect-error — no service uses a screen.
void Actors.Service;

declare const someone: HumanActor;
// @ts-expect-error — the person of the library carries nothing of the project's.
void someone.loyaltyPoints;
