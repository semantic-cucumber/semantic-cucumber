import type { HttpTriggers, InputOf, ResultOfTriggers, UiTriggers, UseCase, UseCaseOfTriggers } from '../use-cases/use-case';
import { actorsModuleOf } from '../../support/module-specifier';
import { SCREEN_GESTURES } from '../../vocabulary/steps/screen-gestures';
import type { Actor } from './actor';
import type { FrontHumanActor } from './front-actors';

/** What `When.ActorPerforms` gives the actor. */
export interface PlaysUseCases {
  /**
   * Plays a use case with its input: its result is what a `Then.Result` checks.
   *
   * @example
   * customer.performs(placeOrder, { sku, quantity })
   */
  performs<I, R>(this: Actor, useCase: UseCase<I, R>, ...input: NoInfer<InputOf<I>>): Promise<R>;
}

/** What `Then.Fact` gives the actor. */
export interface ReadsResults {
  /**
   * What the use case returned the last time this actor played it: a value the application created, to find it in a
   * system. The result itself is checked by `Then.Result`.
   *
   * @example
   * calls.should.contain({ body: { orderId: customer.resultOf(placeOrder).body.id } })
   */
  resultOf<T extends HttpTriggers | UiTriggers>(this: Actor, useCase: UseCaseOfTriggers<T>): ResultOfTriggers<T>;
  resultOf<I, R>(this: Actor, useCase: UseCase<I, R>): R;
}

/** What `Given.ActorHasRoles` gives the actor. */
export interface AssignsRoles {
  /**
   * Gives the actor its roles, in place of those the step would assign without a callback.
   *
   * @example
   * Given.ActorHasRoles('the {customer} is a seller', ['seller'], ({ customer }) => customer.assignRoles(['seller', 'buyer']));
   */
  assignRoles: Actor['assignRoles'];
}

/** What a step of gestures and the exec of a screen use case give the actor: the gestures of its class, made public. */
export interface MakesGestures {
  navigate: FrontHumanActor['navigate'];
  open: FrontHumanActor['open'];
  click: FrontHumanActor['click'];
  fill: FrontHumanActor['fill'];
  press: FrontHumanActor['press'];
  check: FrontHumanActor['check'];
  uncheck: FrontHumanActor['uncheck'];
  hover: FrontHumanActor['hover'];
  focus: FrontHumanActor['focus'];
  waitFor: FrontHumanActor['waitFor'];
  clear: FrontHumanActor['clear'];
  dragTo: FrontHumanActor['dragTo'];
  choose: FrontHumanActor['choose'];
  confirm: FrontHumanActor['confirm'];
  dismiss: FrontHumanActor['dismiss'];
  expand: FrontHumanActor['expand'];
  collapse: FrontHumanActor['collapse'];
}

/**
 * The actor who makes gestures, for a function of the project that is given one.
 *
 * @example
 * const signIn = async (visitor: UIActor, email: string) => { await visitor.fill(LoginPage.email, email); };
 */
export type UIActor<A extends Actor = FrontHumanActor> = A extends FrontHumanActor ? A & MakesGestures : A;

export function refuseBackActorOnAScreen(actor: Actor, useCase: string): asserts actor is UIActor {
  if (SCREEN_GESTURES.every((gesture) => gesture in actor)) return;
  throw new Error(
    `${actor.name} (${actor.constructor.name}) cannot play "${useCase}", a use case of the screen, because an actor of a back makes no gesture. ` +
      `Import the actors from the entry of the front: import { Actors } from '${actorsModuleOf('front')}';`,
  );
}
