import { CucumberExpression, type ParameterType } from '@cucumber/cucumber-expressions';
import { BUILT_IN_SLOT_TYPE_NAMES } from './built-in-slot-types';
import type { KnownSlotType, SlotTypeOrigin } from './unknown-slot-types';

/** A type a placeholder may hold: what it recognises in the phrase, and the value it gives the callback. */
export interface SlotTypeDefinition {
  readonly name: string;
  readonly origin: SlotTypeOrigin;
  readonly regexps: readonly string[];
  /** Its value is an actor: the step's actor, for the operations that act on one. */
  readonly actor: boolean;
  resolve(raw: string, world: unknown): unknown;
}

export interface SlotTypeCatalog {
  get(name: string): SlotTypeDefinition | undefined;
  known(): readonly KnownSlotType[];
}

/** The library's own types: no suite type, and no actor type, may take their names. */
export const LIBRARY_SLOT_TYPES: ReadonlySet<string> = new Set(['text', 'actor', 'actorName', 'actorType']);

/** Cucumber's built-in types, as its registry declares them. */
export const CUCUMBER_BUILT_IN_TYPES: readonly string[] = ['int', 'float', 'word', 'string', 'double', 'bigdecimal', 'biginteger', 'byte', 'short', 'long'];

/** The names an actor type may not take: Cucumber's built-in types and the library's. */
export const RESERVED_TYPE_NAMES: ReadonlySet<string> = new Set([...LIBRARY_SLOT_TYPES, ...BUILT_IN_SLOT_TYPE_NAMES, ...CUCUMBER_BUILT_IN_TYPES]);

interface RegistryWithTypes {
  readonly parameterTypes: Iterable<ParameterType<unknown>>;
  lookupByTypeName(name: string): ParameterType<unknown> | undefined;
}

/**
 * Cucumber's built-in types and the suite's `defineParameterType`: the value is the one Cucumber
 * would give, its transformer applied with the World as `this`.
 */
export function cucumberSlotTypes(registry: unknown): SlotTypeCatalog {
  const types = registry as Partial<RegistryWithTypes> | undefined;
  const expressions = new Map<string, CucumberExpression>();
  const expressionOf = (name: string): CucumberExpression => {
    let expression = expressions.get(name);
    if (expression === undefined) {
      expression = new CucumberExpression(`{${name}}`, registry as never);
      expressions.set(name, expression);
    }
    return expression;
  };

  return {
    get(name) {
      const type = types?.lookupByTypeName?.(name);
      if (type === undefined || name === '' || LIBRARY_SLOT_TYPES.has(name)) return undefined;
      return {
        name,
        origin: type.builtin ? 'built in' : 'declared by defineParameterType',
        regexps: type.regexpStrings,
        actor: false,
        resolve: (raw, world) => expressionOf(name).match(raw)?.[0]?.getValue(world),
      };
    },
    known: () =>
      [...(types?.parameterTypes ?? [])]
        .filter((type) => type.name !== undefined && type.name !== '' && !LIBRARY_SLOT_TYPES.has(type.name))
        .map((type) => ({ name: type.name as string, origin: type.builtin ? 'built in' : 'declared by defineParameterType' })),
  };
}

/** The first catalog that knows a name wins: the library's types before Cucumber's. */
export function chainedSlotTypes(...catalogs: readonly SlotTypeCatalog[]): SlotTypeCatalog {
  return {
    get: (name) => catalogs.reduce<SlotTypeDefinition | undefined>((found, catalog) => found ?? catalog.get(name), undefined),
    known: () => {
      const seen = new Set<string>();
      return catalogs.flatMap((catalog) => catalog.known()).filter((type) => !seen.has(type.name) && seen.add(type.name));
    },
  };
}
