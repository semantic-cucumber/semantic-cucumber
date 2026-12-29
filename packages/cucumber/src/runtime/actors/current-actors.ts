import type { ActorRegistry } from './actor-registry';

/**
 * `Actors.create` must reach the scenario's registry, which lives on the World, while an arrow function has no `this`.
 * The library's parameter types receive the World and drop the registry here just before the callback runs, so
 * `Actors.create` only works from a step using `{actorName}` and `{actorType}`. No race: steps run sequentially and
 * Cucumber isolates parallel runs in separate processes.
 */
export class CurrentActors {
  private registry?: ActorRegistry;

  set(registry: ActorRegistry): void {
    this.registry = registry;
  }

  require(): ActorRegistry {
    if (this.registry === undefined) {
      throw new Error(
        'No actor in context. Actors.create(…) is called from a step whose ' +
          'pattern uses {actorName} and {actorType}, and after initSemantics({ actors }).',
      );
    }
    return this.registry;
  }
}
