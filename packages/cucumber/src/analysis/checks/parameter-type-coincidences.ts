import { ParameterType, ParameterTypeRegistry, RegularExpression } from '@cucumber/cucumber-expressions';
import type { MessageKey, Translate } from '../../i18n';
import type { RegexStepDefinition, SuiteParameterType } from '../../vocabulary/steps/suite-definitions';

/** A capture group of a regex step that Cucumber hands to a suite's parameter type. */
export interface ParameterTypeCoincidence {
  readonly type: string;
  readonly group: string;
  /** Which capture group of the step, from 1: two groups of one regex can be taken over alike. */
  readonly rank: number;
  readonly step: string;
  readonly file: string;
  readonly line: number;
}

/** The suite's type Cucumber would give this group to, if it is one of the suite's. */
export type GroupOwner = (group: string, pattern: RegExp) => string | undefined;

/**
 * The capture groups of regex steps that a suite's parameter type takes over.
 *
 * Cucumber looks every top-level group of a regex step up by its exact source
 * (`ParameterTypeRegistry.lookupByRegexp`): the type it finds transforms the capture, silently.
 * A real suite lost 11 scenarios that way. A warning, never an error: the built-in types do the same
 * on purpose (`(-?\d+)` gives a number), and a suite may rely on it.
 */
export function parameterTypeCoincidences(
  steps: readonly RegexStepDefinition[],
  ownerOf: GroupOwner,
  groupsOf: (pattern: RegExp) => readonly string[] | undefined = captureGroupSources,
): ParameterTypeCoincidence[] {
  return steps.flatMap((step) =>
    (groupsOf(step.pattern) ?? []).flatMap((group, index) => {
      const type = ownerOf(group, step.pattern);
      return type === undefined ? [] : [{ type, group, rank: index + 1, step: step.pattern.source, file: step.file, line: step.line }];
    }),
  );
}

interface RegexpLookup {
  readonly lookupByRegexp: (group: string, pattern: RegExp, text: string) => ParameterType<unknown> | undefined;
}

/**
 * Asks a registry the very question Cucumber asks at matching time, so its arbitration holds: a
 * preferential type wins its regexp (`{int}` keeps `\d+` from a suite's `{outcome}`). When two types
 * tie, Cucumber refuses the step at matching time: the suite's type is named, it is part of the tie.
 */
export function registryOwner(registry: unknown, isSuiteType: (name: string) => boolean): GroupOwner {
  const lookup = registry as Partial<RegexpLookup> | undefined;
  if (typeof lookup?.lookupByRegexp !== 'function') return () => undefined;

  const parameterTypes = [...((registry as { parameterTypes?: Iterable<ParameterType<unknown>> }).parameterTypes ?? [])];
  return (group, pattern) => {
    try {
      const owner = lookup.lookupByRegexp?.(group, pattern, '')?.name;
      return owner !== undefined && isSuiteType(owner) ? owner : undefined;
    } catch {
      return parameterTypes.find((type) => type.name !== undefined && isSuiteType(type.name) && type.regexpStrings.includes(group))?.name;
    }
  };
}

/** A registry holding Cucumber's built-in types plus the suite's ones, as the static analysis reads them. */
export function staticRegistry(types: readonly SuiteParameterType[]): ParameterTypeRegistry {
  const registry = new ParameterTypeRegistry();
  for (const type of types) {
    try {
      registry.defineParameterType(new ParameterType(type.name, [...type.regexps], null, (value: string) => value, true, false));
    } catch {
      // A name defined twice is Cucumber's own error to raise when the suite loads, not the analysis'.
    }
  }
  return registry;
}

interface GroupTree {
  readonly treeRegexp?: { readonly groupBuilder?: { readonly children?: readonly { readonly source: string }[] } };
}

/**
 * The sources of a regex's top-level capture groups, cut by Cucumber's own parser so that escapes,
 * classes and non-capturing groups split exactly as at matching time. The parser sits in a private
 * field, pinned by a unit test: when it is gone, nothing is reported rather than a wrong cut.
 */
export function captureGroupSources(pattern: RegExp): readonly string[] | undefined {
  const expression = new RegularExpression(pattern, new ParameterTypeRegistry()) as unknown as GroupTree;
  return expression.treeRegexp?.groupBuilder?.children?.map((group) => group.source);
}

export function describeParameterTypeCoincidences(
  coincidences: readonly ParameterTypeCoincidence[],
  translate: Translate<MessageKey>,
): string[] {
  if (coincidences.length === 0) return [];
  const placeOf = (coincidence: ParameterTypeCoincidence): string => `${coincidence.file}:${coincidence.line}`;
  // Two groups of one regex given to one type read as one line, their ranks together: two identical lines read as a doubled one.
  const rows = new Map<string, { place: string; group: string; type: string; ranks: number[] }>();
  for (const coincidence of coincidences) {
    const key = `${placeOf(coincidence)}\u0000${coincidence.group}\u0000${coincidence.type}`;
    const row = rows.get(key);
    if (row === undefined) rows.set(key, { place: placeOf(coincidence), group: coincidence.group, type: coincidence.type, ranks: [coincidence.rank] });
    else row.ranks.push(coincidence.rank);
  }
  const groupsOf = (ranks: readonly number[]): string => translate('coincidence.groups', { count: ranks.length, ranks: ranks.join(', ') });
  const placeWidth = Math.max(...[...rows.values()].map((row) => row.place.length));
  const groupsWidth = Math.max(...[...rows.values()].map((row) => groupsOf(row.ranks).length));
  return [
    translate('coincidence.title', { count: coincidences.length }),
    ...[...rows.values()].map(
      (row) => `    ${translate('coincidence.line', { place: row.place.padEnd(placeWidth), groups: groupsOf(row.ranks).padEnd(groupsWidth), group: row.group, type: row.type })}`,
    ),
    translate('coincidence.remedy'),
  ];
}
