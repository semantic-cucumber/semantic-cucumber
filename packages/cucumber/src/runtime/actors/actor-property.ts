import type { Actor } from './actor';

/**
 * A fact is neither a role nor a scope but a business state of the actor ("registration not finished"). `establish`
 * sets it up through the systems, like an action's `exec`, but on the `Given` side: the actor does not act.
 */
export interface ActorPropertyDefinition<A extends Actor = Actor, Values = unknown> {
  readonly establish: (actor: A, values: Values) => unknown | Promise<unknown>;
}

/**
 * `name` is model data: the analysis reads it and the report shows it as a named context. A fact never carries an
 * authorization reason: it names the situation, it neither allows nor denies.
 */
export class ActorProperty<A extends Actor = Actor, Values = unknown> {
  constructor(
    readonly name: string,
    private readonly definition: ActorPropertyDefinition<A, Values>,
  ) {}

  // Left in the published declarations: `Given.ActorHasProperty` takes any object with a name and an `establish`.
  establish(actor: A, values: Values): unknown | Promise<unknown> {
    return this.definition.establish(actor, values);
  }
}
