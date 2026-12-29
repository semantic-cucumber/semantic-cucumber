import { ActorRegistry, type ActorTypeRegistry } from './actor-registry';
import type { CurrentActors } from './current-actors';
import type { Actor } from './actor';

const REGISTRY = Symbol.for('semantic-cucumber.actors');

type WorldWithActors = { [REGISTRY]?: ActorRegistry };

/**
 * The scenario's actors, made current for `Actors.create`.
 *
 * Cucumber creates a new World per scenario: the registry held there is isolated without any
 * reset hook. That property — verified, not assumed — is what keeps the actor layer reversible.
 */
export function enteringActors(types: ActorTypeRegistry, current: CurrentActors): (world: unknown) => ActorRegistry {
  return (world) => {
    const registry = actorsOf(world, types);
    current.set(registry);
    return registry;
  };
}

export function actorsOf(world: unknown, types: ActorTypeRegistry): ActorRegistry {
  const holder = world as WorldWithActors;
  const known = holder[REGISTRY];
  if (known !== undefined) return known;

  const registry = new ActorRegistry(types);
  holder[REGISTRY] = registry;
  return registry;
}

export function actorsPresentIn(world: unknown): readonly Actor[] {
  return (world as WorldWithActors)[REGISTRY]?.all() ?? [];
}
