import type { Actor } from './actor';
import type { ActorRegistry, ActorType, ActorTypeRegistry } from './actor-registry';
import { actorExpression, actorTypeAlternation, NAMED_ACTOR } from '../../vocabulary/steps/actor-expression';
import { LIBRARY_SLOT_TYPES, type SlotTypeCatalog, type SlotTypeDefinition } from '../../vocabulary/slots/slot-types';
import { escapeRegExp } from '../../support/escape-regexp';

const TEXT: SlotTypeDefinition = { name: 'text', origin: 'built in', regexps: ['.*'], actor: false, resolve: (raw) => raw };

export interface ActorSlotDependencies {
  readonly types: ActorTypeRegistry;
  /** The scenario's actors, held by the World and made current for `Actors.create`. */
  readonly enter: (world: unknown) => ActorRegistry;
}

/**
 * `text`, the actors' types, and each declared actor type as a type of its own.
 *
 * Read on each call rather than copied: actor types are declared by `initSemantics`, which may
 * run after the steps that name them are registered.
 */
export function librarySlotTypes(deps: ActorSlotDependencies): SlotTypeCatalog {
  const definitionOf = (name: string): SlotTypeDefinition | undefined => {
    if (name === 'text') return TEXT;
    if (name === 'actorName') return actorNameType(deps);
    if (name === 'actorType') return actorTypeType(deps.types);
    if (name === 'actor') return anyActorType(deps);
    const type = deps.types.get(name);
    return type === undefined ? undefined : declaredActorType(type, deps);
  };
  return {
    get: definitionOf,
    known: () => [...LIBRARY_SLOT_TYPES, ...deps.types.names()].map((name) => ({ name, origin: name === 'text' ? 'built in' : 'declared in initSemantics' })),
  };
}

function actorNameType(deps: ActorSlotDependencies): SlotTypeDefinition {
  return {
    name: 'actorName',
    origin: 'built in',
    regexps: [NAMED_ACTOR],
    actor: false,
    resolve(raw, world) {
      // The step introducing an actor may name nothing else of the library's: its registry is set here.
      deps.enter(world);
      return raw;
    },
  };
}

function actorTypeType(types: ActorTypeRegistry): SlotTypeDefinition {
  const names = types.names();
  return {
    name: 'actorType',
    origin: 'built in',
    regexps: [names.length === 0 ? '(?!)' : actorTypeAlternation(names)],
    actor: false,
    resolve: (raw) => types.get(raw) as ActorType,
  };
}

function anyActorType(deps: ActorSlotDependencies): SlotTypeDefinition {
  const names = deps.types.names();
  return {
    name: 'actor',
    origin: 'built in',
    regexps: [names.length === 0 ? '.+?' : actorExpression(names)],
    actor: true,
    resolve(raw, world) {
      if (names.length === 0) throw undeclaredActor(raw);
      return deps.enter(world).resolve(raw);
    },
  };
}

/** `{customer}`: the type's anonymous actor, or a named actor introduced as a customer. */
function declaredActorType(type: ActorType, deps: ActorSlotDependencies): SlotTypeDefinition {
  return {
    name: type.name,
    origin: 'declared in initSemantics',
    regexps: [escapeRegExp(type.name), NAMED_ACTOR],
    actor: true,
    resolve(raw, world) {
      const actor: Actor = deps.enter(world).resolve(raw);
      if (actor.type !== type.name) throw actorOfAnotherType(raw, actor.type, type.name);
      return actor;
    },
  };
}

function actorOfAnotherType(name: string, actual: string, expected: string): Error {
  return new Error(`"${name}" is introduced as ${actual}, and this placeholder expects ${expected}.`);
}

function undeclaredActor(phrase: string): Error {
  const typeName = phrase.replace(/^(the|an?)\s+/i, '');
  return new Error(
    `"${phrase}" names an actor, and no actor type is declared. ` +
      `Declare it: initSemantics({ actors: { '${typeName}': … } }), ` +
      `or let \`semantic-cucumber generate actor '${typeName}' --kind <kind>\` write and list it.`,
  );
}
