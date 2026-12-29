import { Actor, anonymousDerived } from './actor';
import { identityOf } from './actor-identity';
import { extendsAnAnonymousActor, FrontHumanActor } from './front-actors';
import { SCREEN_GESTURES } from '../../vocabulary/steps/screen-gestures';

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
    refuseFormerRoleMethod(name, Class);
    refuseMemberOfTheLibrary(name, Class);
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
  if (identityOf(Class.prototype).signOut === identityOf(Actor.prototype).signOut) return;
  throw new Error(
    `Actor "${name}" (${Class.name}) overrides signOut(): the library holds what an ` +
      'actor presents, so only the library can remove it. Remove the override; to ' +
      "test the application's sign-out, write its gestures in a When.",
  );
}

// An override left under the former name would never be called, and its mock never installed.
function refuseFormerRoleMethod(name: string, Class: ActorConstructor<Actor>): void {
  if (!('hasRoles' in Class.prototype)) return;
  throw new Error(`Actor "${name}" (${Class.name}) declares hasRoles(), which the library no longer calls. Rename it to assignRoles().`);
}

const CLASSES_OF_THE_LIBRARY: readonly object[] = [Actor.prototype, FrontHumanActor.prototype];

const GIVEN_BY_THE_STEPS = ['performs', 'resultOf'] as const;
const GIVEN_TO_EVERY_ACTOR = ['useLocale'] as const;

// A member of the project under one of these names would replace the library's own, for every exec and every step. An
// actor of a back has no gesture to replace, but `check` tells a gesture by its name and would take its member for one.
function refuseMemberOfTheLibrary(name: string, Class: ActorConstructor<Actor>): void {
  const declared = new Set(Object.keys(builtToBeRead(name, Class)));
  for (let prototype: object = Class.prototype; !CLASSES_OF_THE_LIBRARY.includes(prototype); prototype = Object.getPrototypeOf(prototype) as object) {
    for (const member of Object.getOwnPropertyNames(prototype)) declared.add(member);
  }
  const gesture = SCREEN_GESTURES.find((candidate) => declared.has(candidate));
  if (gesture !== undefined) throw new Error(`Actor "${name}" (${Class.name}) declares ${gesture}, the name of a screen gesture. Rename it.`);
  const given = GIVEN_BY_THE_STEPS.find((candidate) => declared.has(candidate));
  if (given !== undefined) throw new Error(`Actor "${name}" (${Class.name}) declares ${given}, which the library gives an actor in its steps. Rename it.`);
  const own = GIVEN_TO_EVERY_ACTOR.find((candidate) => declared.has(candidate));
  if (own !== undefined) throw new Error(`Actor "${name}" (${Class.name}) declares ${own}, which the library gives every actor. Rename it.`);
}

function builtToBeRead(name: string, Class: ActorConstructor<Actor>): Actor {
  try {
    return new Class(name, name);
  } catch (error) {
    throw new Error(`Actor "${name}" (${Class.name}) could not be built to check its members: ${error instanceof Error ? error.message : String(error)}`, { cause: error });
  }
}

function refuseDerivedAnonymous(name: string, Class: ActorConstructor<Actor>): void {
  if (!extendsAnAnonymousActor(Class)) return;
  throw anonymousDerived(`${Class.name} ("${name}")`);
}

function alreadyPresented(name: string, type: string): Error {
  return new Error(
    `"${name}" is already introduced in this scenario, as ${type}. A ` +
      'second introduction would erase the state set up in between.',
  );
}
