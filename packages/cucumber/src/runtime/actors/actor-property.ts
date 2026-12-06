import type { Actor } from './actor';

/**
 * A fact is neither a role nor a scope but a business state of the actor ("registration not finished"). `establish`
 * sets it up through the systems, like an action's `exec`, but on the `Given` side: the actor does not act.
 */
export interface ActorPropertyDefinition<A extends Actor = Actor> {
  readonly establish: (actor: A) => unknown | Promise<unknown>;
}

/**
 * `name` is model data: the analysis reads it and the report shows it as a named context. A fact never carries an
 * authorization reason: it names the situation, it neither allows nor denies.
 */
export class ActorProperty<A extends Actor = Actor> {
  constructor(
    readonly name: string,
    private readonly definition: ActorPropertyDefinition<A>,
  ) {}

  /** @internal */
  establish(actor: A): unknown | Promise<unknown> {
    return this.definition.establish(actor);
  }
}
