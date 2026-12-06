import { Actor, AnonymousActor, anonymousDerived } from './actor';

export type ActorConstructor<T extends Actor = Actor> = new (name: string, type: string) => T;

export interface ActorType<T extends Actor = Actor> {
  readonly name: string;
  readonly Class: ActorConstructor<T>;
}

// A registry rather than a module variable: tests build their own.
export class ActorTypeRegistry {
  private readonly types = new Map<string, ActorType>();

  define<T extends Actor>(name: string, Class: ActorConstructor<T>): ActorType<T> {
    refuseOverriddenSignOut(name, Class);
    refuseDerivedAnonymous(name, Class);
    const type: ActorType<T> = { name, Class };
    this.types.set(name, type as ActorType);
    return type;
  }

  get(name: string): ActorType | undefined {
    return this.types.get(name);
  }

  names(): string[] {
    return [...this.types.keys()];
  }
}

// Lives in the Cucumber World, recreated per scenario: no reset hook is needed.
export class ActorRegistry {
  private readonly actors = new Map<string, Actor>();

  constructor(private readonly types: ActorTypeRegistry) {}

  /**
   * By type ("a customer calls…"), an unnamed actor is created on first use, one per type and scenario. By name
   * ("Alice calls…"), it must have been introduced, or the class to build would be unknown.
   */
  resolve(designation: string): Actor {
    const known = this.actors.get(designation);
    if (known !== undefined) return known;

    const type = this.types.get(designation);
    if (type === undefined) throw unknownActor(designation, this.types.names());

    return this.create(designation, type);
  }

  /** Refuses a second introduction of one name: it would silently erase the state set in between. */
  create<T extends Actor>(name: string, type: ActorType<T>): T {
    const existing = this.actors.get(name);
    if (existing !== undefined) throw alreadyPresented(name, existing.type);

    const actor = new type.Class(name, type.name);
    this.actors.set(name, actor);
    return actor;
  }

  /** In order of appearance. */
  all(): Actor[] {
    return [...this.actors.values()];
  }
}

function unknownActor(designation: string, declared: readonly string[]): Error {
  return new Error(
    `"${designation}" is not introduced by any step of this scenario, and it is ` +
      `not a declared actor type (${declared.join(', ') || 'none'}). ` +
      `Add a step that introduces it — "${designation} is a …" —, use the ` +
      'type name, or declare it in initSemantics({ actors }) (`semantic-cucumber generate actor` does). For a signed-out ' +
      'user: { visitor: Actors.Anonymous }. An unknown actor is never anonymous ' +
      'by default: a typo would then produce the expected refusal.',
  );
}

function refuseOverriddenSignOut(name: string, Class: ActorConstructor<Actor>): void {
  if (Class.prototype.signOut === Actor.prototype.signOut) return;
  throw new Error(
    `Actor "${name}" (${Class.name}) overrides signOut(): the library holds what an ` +
      'actor presents, so only the library can remove it. Remove the override; to ' +
      "test the application's sign-out, write its gestures in a When.",
  );
}

function refuseDerivedAnonymous(name: string, Class: ActorConstructor<Actor>): void {
  if (Class === AnonymousActor || !(Class.prototype instanceof AnonymousActor)) return;
  throw anonymousDerived(`${Class.name} ("${name}")`);
}

function alreadyPresented(name: string, type: string): Error {
  return new Error(
    `"${name}" is already introduced in this scenario, as ${type}. A ` +
      'second introduction would erase the state set up in between.',
  );
}
