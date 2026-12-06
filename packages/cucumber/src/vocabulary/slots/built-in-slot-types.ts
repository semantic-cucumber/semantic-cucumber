import { DURATION_PATTERN, parseDuration } from '../time/duration';
import { INSTANT_PATTERN, instantNamed } from '../time/instant-text';
import type { ScenarioClock } from '../time/scenario-clock';
import type { SlotTypeCatalog, SlotTypeDefinition } from './slot-types';

/** Cucumber's `{string}`: double or single quotes, a backslash escaping its own quote. */
const QUOTED_TEXT = [`"([^"\\\\]*(\\\\.[^"\\\\]*)*)"`, `'([^'\\\\]*(\\\\.[^'\\\\]*)*)'`];

interface BuiltInSlotType {
  readonly name: string;
  readonly regexps: readonly string[];
  /** The value as far as the analysis can know it, without a scenario. */
  readonly staticValue: (raw: string) => string;
}

/**
 * The types the library provides beyond Cucumber's and the actors': one list, read by the run, the
 * matching of `check` and the placeholder check alike. Before it, `duration` was known to the run and to the
 * placeholder check, not to the matching: `check` declared dead a former body still played (essai 2 bis, D1).
 */
const BUILT_IN_SLOT_TYPES: readonly BuiltInSlotType[] = [
  { name: 'instant', regexps: [INSTANT_PATTERN], staticValue: (raw) => raw },
  { name: 'duration', regexps: [DURATION_PATTERN], staticValue: (raw) => raw },
  { name: 'scope', regexps: QUOTED_TEXT, staticValue: unquoted },
  { name: 'resource', regexps: QUOTED_TEXT, staticValue: unquoted },
];

export const BUILT_IN_SLOT_TYPE_NAMES: readonly string[] = BUILT_IN_SLOT_TYPES.map((type) => type.name);

function builtInType(name: string): BuiltInSlotType | undefined {
  return BUILT_IN_SLOT_TYPES.find((type) => type.name === name);
}

/** What a built-in type recognises, for the analysis; `undefined` for any other name. */
export function builtInSlotPatterns(name: string): readonly string[] | undefined {
  return builtInType(name)?.regexps;
}

/** The value the analysis reads in a phrase: a scope or a resource without its quotes. */
export function builtInStaticValue(name: string, raw: string): string | undefined {
  return builtInType(name)?.staticValue(raw);
}

/**
 * The built-in types at run time, consulted after the suite's: a suite that already declares one of these
 * names keeps its own, and the library's stay additive.
 */
export function builtInSlotTypes(clock: ScenarioClock): SlotTypeCatalog {
  const definitionOf = (name: string): SlotTypeDefinition | undefined => {
    const type = builtInType(name);
    if (type === undefined) return undefined;
    return { name, origin: 'built in', regexps: type.regexps, actor: false, resolve: resolverOf(name, type, clock) };
  };
  return {
    get: definitionOf,
    known: () => BUILT_IN_SLOT_TYPE_NAMES.map((name) => ({ name, origin: 'built in' })),
  };
}

// An instant counts from the scenario's now, a duration is a length, the others are their text.
function resolverOf(name: string, type: BuiltInSlotType, clock: ScenarioClock): SlotTypeDefinition['resolve'] {
  if (name === 'instant') return (raw, world) => instantNamed(raw, clock.nowOf(world)) ?? raw;
  if (name === 'duration') return (raw) => parseDuration(raw);
  return (raw) => type.staticValue(raw);
}

function unquoted(raw: string): string {
  const quote = raw[0];
  if ((quote !== '"' && quote !== "'") || raw.at(-1) !== quote) return raw;
  return raw.slice(1, -1).replaceAll(`\\${quote}`, quote);
}
