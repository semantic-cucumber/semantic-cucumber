import { runKeyOf } from '../../../../../../../vocabulary/scenario-identity';
import type { MessageKey } from '../../../../../../../i18n/catalogs';
import type { ViewText, CatalogText } from '../../../../../../../support/view-text';
import type { SystemDown } from '../../../../../../../model/dependencies/dependency-outage';
import { rolesOfInput, type InputOperations, type InputRole, type ScenarioSteps } from '../../../../../../../model/dependencies/input-roles';
import { isFrontCorpus } from '../../../../../../../model/judgements/project/front-facet';
import type { ReportModel } from '../../../../../../../model/judgements/project/model';
import { isDataFamily } from '../../../../../../ui/families';
import { declaredSystemsOf } from '../../../../../../../model/judgements/project/coverage/declared-systems';
import { familyOfSystemName, type BoxSystemReading } from '../scenario/box/box-stage';

/** The Explorer's Systems view: one entry per system a scenario touches, its figures, then its scenarios and slices. */

export type SystemGroup = 'data' | 'partners' | 'messages';
export type SystemRole = InputRole | 'failure';

interface InputReading extends InputOperations {
  readonly system: string;
  readonly family: string;
  readonly kinds?: Readonly<Record<string, 'query' | 'command'>>;
  readonly tables?: readonly string[];
}

interface EffectReading {
  readonly system: string;
  readonly family: string;
  readonly label: string;
  readonly key?: string;
}

export interface SystemViewScenario extends ScenarioSteps {
  readonly key: string;
  readonly inputs: readonly InputReading[];
  readonly failures: readonly SystemDown[];
  readonly effects: readonly EffectReading[];
  readonly stateChanges?: readonly EffectReading[];
  readonly absences: readonly EffectReading[];
}

/** A state a run seeded: `systemKey` is `<system>.<table>`, `system` the display label when the key is absent. */
export interface SeededReading {
  readonly system: string;
  readonly systemKey?: string;
}

export interface ThirdPartyReading {
  readonly name: string;
  readonly family: string;
  readonly observed: boolean;
}

export interface SystemViewSource {
  readonly scenarios: readonly SystemViewScenario[];
  readonly thirdParties: readonly ThirdPartyReading[];
  readonly declaredSystems: readonly BoxSystemReading[];
  readonly seededOf: (scenario: SystemViewScenario) => readonly SeededReading[];
}

export interface SystemEntry {
  readonly name: string;
  readonly family: string;
  readonly group: SystemGroup;
  readonly scenarioKeys: readonly string[];
  readonly preparedKeys: readonly string[];
  readonly verifiedKeys: readonly string[];
  readonly failingKeys: readonly string[];
  readonly failure?: 'met' | 'missed' | 'unverified';
  readonly simulatesFailure: boolean;
  /** A third party the corpus declares or writes to and no scenario ever wrote to. */
  readonly neverObserved: boolean;
}

export interface SliceUsage {
  readonly name: string;
  readonly preparedBy: readonly string[];
  readonly verifiedBy: readonly string[];
}

export interface OperationUsage {
  readonly name: string;
  readonly scenarioKeys: readonly string[];
}

export interface SystemDetail {
  readonly scenarios: readonly { readonly key: string; readonly roles: readonly SystemRole[] }[];
  /** The tables of a database, the keys of a cache — from the run, the static reading and the verified changes. */
  readonly slices: readonly SliceUsage[];
  readonly operations?: {
    readonly reads: readonly OperationUsage[];
    readonly writes: readonly OperationUsage[];
    readonly other: readonly OperationUsage[];
  };
  /** The events, mails or pushes the scenarios verify, by label. */
  readonly messages: readonly OperationUsage[];
}

function systemGroupOf(family: string): SystemGroup {
  if (isDataFamily(family)) return 'data';
  return family === 'partner' ? 'partners' : 'messages';
}

function addToIndex<Value>(index: Map<string, Set<Value>>, name: string, value: Value): void {
  const bucket = index.get(name) ?? new Set<Value>();
  bucket.add(value);
  index.set(name, bucket);
}

/** Splits a seeded key `<system>.<slice>` using the systems already known, the first dot otherwise. */
export function splitSeededKey(
  reading: SeededReading,
  knownNames: readonly string[],
): { readonly system: string; readonly slice?: string } {
  const full = reading.systemKey ?? reading.system.split(' / ')[0] ?? reading.system;
  const known = knownNames
    .filter((name) => full === name || full.startsWith(`${name}.`))
    .sort((left, right) => right.length - left.length)[0];
  if (known !== undefined) return full === known ? { system: known } : { system: known, slice: full.slice(known.length + 1) };
  const dot = full.indexOf('.');
  return dot === -1 ? { system: full } : { system: full.slice(0, dot), slice: full.slice(dot + 1) };
}

/** The slice a verified change names: its key `<system>.<slice>.<change>`, else its label `<slice>.<change>`. */
export function verifiedSliceOf(change: EffectReading): string | undefined {
  const fromKey = change.key !== undefined && change.key.startsWith(`${change.system}.`)
    ? change.key.slice(change.system.length + 1)
    : undefined;
  const dotted = fromKey ?? (change.label.includes('.') ? change.label : undefined);
  return dotted?.split('.')[0] || undefined;
}

interface Touch {
  readonly scenarioKey: string;
  readonly system: string;
  readonly family: string;
  readonly role: SystemRole;
}

function touchesOf(scenario: SystemViewScenario, knownNames: readonly string[], seeded: readonly SeededReading[], declaredSystems: readonly BoxSystemReading[]): Touch[] {
  const touch = (system: string, family: string, role: SystemRole): Touch => ({ scenarioKey: scenario.key, system, family, role });
  const verified = [...scenario.effects, ...(scenario.stateChanges ?? []), ...scenario.absences];
  return [
    ...scenario.inputs.flatMap((input) => rolesOfInput(input, scenario.gherkin).map((role) => touch(input.system, input.family, role))),
    ...scenario.failures.map((failure) => touch(failure.system, failure.family, 'failure')),
    ...verified.map((effect) => touch(effect.system, effect.family, 'verified')),
    ...seeded.map((reading) => {
      const { system } = splitSeededKey(reading, knownNames);
      return touch(system, familyOfSystemName(system, declaredSystems), 'prepared');
    }),
  ];
}

function knownSystemNames(source: SystemViewSource): string[] {
  const names = new Set<string>([...source.thirdParties, ...source.declaredSystems].map((system) => system.name));
  for (const scenario of source.scenarios) {
    for (const reading of [...scenario.inputs, ...scenario.effects, ...(scenario.stateChanges ?? []), ...scenario.absences]) {
      names.add(reading.system);
    }
  }
  return [...names];
}

export function buildSystemEntries(source: SystemViewSource): SystemEntry[] {
  const knownNames = knownSystemNames(source);
  const thirdPartyByName = new Map(source.thirdParties.map((party) => [party.name, party]));
  const touches = source.scenarios.flatMap((scenario) => touchesOf(scenario, knownNames, source.seededOf(scenario), source.declaredSystems));

  const families = new Map<string, string>();
  const byRole = new Map<SystemRole, Map<string, Set<string>>>([
    ['prepared', new Map()],
    ['verified', new Map()],
    ['failure', new Map()],
  ]);
  const touching = new Map<string, Set<string>>();
  for (const touch of touches) {
    if (!families.has(touch.system)) families.set(touch.system, touch.family);
    addToIndex(touching, touch.system, touch.scenarioKey);
    addToIndex(byRole.get(touch.role) as Map<string, Set<string>>, touch.system, touch.scenarioKey);
  }
  for (const party of source.thirdParties) if (!families.has(party.name)) families.set(party.name, party.family);

  const keysOf = (role: SystemRole, name: string): string[] => [...(byRole.get(role)?.get(name) ?? [])];
  // A model frozen before the report read the runs for its failures took each one for met.
  const failureOf = (name: string): SystemEntry['failure'] => {
    const states = source.scenarios.flatMap((scenario) => scenario.failures.filter((failure) => failure.system === name).map((failure) => failure.outage ?? 'met'));
    return states.includes('met') ? 'met' : states.includes('missed') ? 'missed' : states.length > 0 ? 'unverified' : undefined;
  };
  return [...families.entries()]
    .map(([name, family]): SystemEntry => {
      const failure = failureOf(name);
      return {
        name,
        family,
        group: systemGroupOf(family),
        scenarioKeys: [...(touching.get(name) ?? [])],
        preparedKeys: keysOf('prepared', name),
        verifiedKeys: keysOf('verified', name),
        failingKeys: keysOf('failure', name),
        ...(failure === undefined ? {} : { failure }),
        simulatesFailure: failure === 'met',
        neverObserved: thirdPartyByName.get(name)?.observed === false,
      };
    })
    .sort((left, right) => right.scenarioKeys.length - left.scenarioKeys.length || left.name.localeCompare(right.name));
}

export function groupSystemEntries(entries: readonly SystemEntry[]): { readonly group: SystemGroup; readonly entries: SystemEntry[] }[] {
  const GROUP_ORDER: readonly SystemGroup[] = ['data', 'partners', 'messages'];
  return GROUP_ORDER.map((group) => ({ group, entries: entries.filter((entry) => entry.group === group) })).filter(
    (grouped) => grouped.entries.length > 0,
  );
}

export function filterSystemEntries(
  entries: readonly SystemEntry[],
  filter: { readonly text?: string; readonly family?: string },
): SystemEntry[] {
  const text = (filter.text ?? '').trim().toLowerCase();
  return entries.filter(
    (entry) => (!filter.family || entry.family === filter.family) && (text === '' || entry.name.toLowerCase().includes(text)),
  );
}

function sliceUsages(entry: SystemEntry, source: SystemViewSource): SliceUsage[] {
  const knownNames = knownSystemNames(source);
  const prepared = new Map<string, Set<string>>();
  const verified = new Map<string, Set<string>>();
  for (const scenario of source.scenarios) {
    for (const input of scenario.inputs) {
      if (input.system === entry.name) for (const table of input.tables ?? []) addToIndex(prepared, table, scenario.key);
    }
    for (const change of scenario.stateChanges ?? []) {
      const slice = change.system === entry.name ? verifiedSliceOf(change) : undefined;
      if (slice !== undefined) addToIndex(verified, slice, scenario.key);
    }
    for (const reading of source.seededOf(scenario)) {
      const { system, slice } = splitSeededKey(reading, knownNames);
      if (system === entry.name && slice !== undefined) addToIndex(prepared, slice, scenario.key);
    }
  }
  return [...new Set([...prepared.keys(), ...verified.keys()])].sort().map((name) => ({
    name,
    preparedBy: [...(prepared.get(name) ?? [])],
    verifiedBy: [...(verified.get(name) ?? [])],
  }));
}

function operationUsages(entry: SystemEntry, scenarios: readonly SystemViewScenario[]): NonNullable<SystemDetail['operations']> {
  const kindOf = new Map<string, 'query' | 'command'>();
  const calledBy = new Map<string, Set<string>>();
  const writtenBy = new Map<string, Set<string>>();
  for (const scenario of scenarios) {
    for (const input of scenario.inputs.filter((candidate) => candidate.system === entry.name)) {
      for (const op of input.ops) {
        const kind = input.kinds?.[op];
        if (kind !== undefined) kindOf.set(op, kind);
        addToIndex(calledBy, op, scenario.key);
      }
    }
    for (const effect of scenario.effects.filter((candidate) => candidate.system === entry.name)) {
      addToIndex(writtenBy, effect.label, scenario.key);
    }
  }
  const reads = new Map<string, Set<string>>();
  const writes = new Map<string, Set<string>>(writtenBy);
  const other = new Map<string, Set<string>>();
  // A command still in input is read and written: only the commands a scenario reads stay there.
  for (const [op, keys] of calledBy) {
    const kind = kindOf.get(op);
    const targets = kind === 'query' ? [reads] : kind === 'command' ? [reads, writes] : [other];
    for (const target of targets) for (const key of keys) addToIndex(target, op, key);
  }
  const usages = (index: Map<string, Set<string>>): OperationUsage[] =>
    [...index].map(([name, keys]) => ({ name, scenarioKeys: [...keys] }));
  return { reads: usages(reads), writes: usages(writes), other: usages(other) };
}

function messageUsages(entry: SystemEntry, scenarios: readonly SystemViewScenario[]): OperationUsage[] {
  const senders = new Map<string, Set<string>>();
  for (const scenario of scenarios) {
    for (const effect of scenario.effects.filter((candidate) => candidate.system === entry.name)) {
      addToIndex(senders, effect.label, scenario.key);
    }
  }
  return [...senders].map(([name, keys]) => ({ name, scenarioKeys: [...keys] }));
}

export function buildSystemDetail(entry: SystemEntry, source: SystemViewSource): SystemDetail {
  const rolesOf = (key: string): SystemRole[] => [
    ...(entry.preparedKeys.includes(key) ? (['prepared'] as const) : []),
    ...(entry.verifiedKeys.includes(key) ? (['verified'] as const) : []),
    ...(entry.failingKeys.includes(key) ? (['failure'] as const) : []),
  ];
  return {
    scenarios: entry.scenarioKeys.map((key) => ({ key, roles: rolesOf(key) })),
    slices: entry.group === 'data' ? sliceUsages(entry, source) : [],
    ...(entry.group === 'partners' ? { operations: operationUsages(entry, source.scenarios) } : {}),
    messages: entry.group === 'messages' ? messageUsages(entry, source.scenarios) : [],
  };
}

/** The natures present, for the filter to offer. */
export function systemFamiliesOf(entries: readonly SystemEntry[]): string[] {
  return [...new Set(entries.map((entry) => entry.family))].sort();
}

export type FailureBadge = 'met' | 'missed' | 'unverified' | 'never';

export interface SystemCard {
  readonly name: string;
  readonly family: string;
  readonly scenarios: number;
  readonly prepared: number;
  readonly verified: number;
  readonly down: number;
  readonly failureBadge?: FailureBadge;
  readonly neverObserved: boolean;
}

export interface SystemCards {
  readonly found: number;
  readonly groups: readonly { readonly group: SystemGroup; readonly cards: readonly SystemCard[] }[];
}

export interface ScenarioNaming {
  readonly key: string;
  readonly label?: string;
  readonly scenario?: string;
}

export interface NamedKey {
  readonly key: string;
  /** Absent when the model lacks a name for it: the page shows its key. */
  readonly name?: string;
}

export interface SheetSection {
  readonly title: 'systems.slice.tables' | 'systems.slice.keys' | 'systems.slice.reads' | 'systems.slice.writes' | 'systems.slice.other' | 'systems.slice.messages';
  readonly slices?: readonly { readonly name: string; readonly preparedBy: readonly NamedKey[]; readonly verifiedBy: readonly NamedKey[] }[];
  readonly usages?: readonly { readonly name: string; readonly usedBy: readonly NamedKey[] }[];
}

export interface SystemSheet {
  readonly sections: readonly SheetSection[];
  readonly seeApis: boolean;
  readonly seeEvents: boolean;
  readonly scenarios: readonly (NamedKey & { readonly roles: readonly SystemRole[] })[];
}

export interface SystemSheetContext {
  readonly apiSystems: readonly string[];
  readonly declaresEvents: boolean;
  readonly scenarios: readonly ScenarioNaming[];
}

/** A failure owed and never simulated is a gap worth seeing; a database seldom fails on purpose. */
function systemCardOf(entry: SystemEntry, owedFamilies: readonly string[]): SystemCard {
  const failureBadge: FailureBadge | undefined = entry.failure ?? (owedFamilies.includes(entry.family) ? 'never' : undefined);
  return {
    name: entry.name,
    family: entry.family,
    scenarios: entry.scenarioKeys.length,
    prepared: entry.preparedKeys.length,
    verified: entry.verifiedKeys.length,
    down: entry.failingKeys.length,
    ...(failureBadge === undefined ? {} : { failureBadge }),
    neverObserved: entry.neverObserved,
  };
}

export function systemCardsOf(entries: readonly SystemEntry[], filter: { readonly text: string; readonly family: string }, owedFamilies: readonly string[]): SystemCards {
  const shown = filterSystemEntries(entries, filter);
  return {
    found: shown.length,
    groups: groupSystemEntries(shown).map(({ group, entries: members }) => ({ group, cards: members.map((entry) => systemCardOf(entry, owedFamilies)) })),
  };
}

export function systemSheetOf(entry: SystemEntry, detail: SystemDetail, context: SystemSheetContext): SystemSheet {
  const names = new Map(context.scenarios.map((scenario) => [scenario.key, scenario.label || scenario.scenario]));
  const named = (key: string): NamedKey => {
    const name = names.get(key);
    return name ? { key, name } : { key };
  };
  const usagesOf = (title: SheetSection['title'], usages: readonly OperationUsage[]): SheetSection[] =>
    usages.length === 0 ? [] : [{ title, usages: usages.map((usage) => ({ name: usage.name, usedBy: usage.scenarioKeys.map(named) })) }];
  const slicesOf = (title: SheetSection['title']): SheetSection[] =>
    detail.slices.length === 0
      ? []
      : [{ title, slices: detail.slices.map((slice) => ({ name: slice.name, preparedBy: slice.preparedBy.map(named), verifiedBy: slice.verifiedBy.map(named) })) }];
  const operations = detail.operations ?? { reads: [], writes: [], other: [] };
  const sections =
    entry.group === 'data'
      ? slicesOf(entry.family === 'cache' ? 'systems.slice.keys' : 'systems.slice.tables')
      : entry.group === 'partners'
        ? [...usagesOf('systems.slice.reads', operations.reads), ...usagesOf('systems.slice.writes', operations.writes), ...usagesOf('systems.slice.other', operations.other)]
        : usagesOf('systems.slice.messages', detail.messages);
  return {
    sections,
    seeApis: context.apiSystems.includes(entry.name),
    seeEvents: entry.family === 'event' && context.declaresEvents,
    scenarios: detail.scenarios.map(({ key, roles }) => ({ ...named(key), roles })),
  };
}

export interface SystemFigure {
  readonly value: number;
  readonly label: CatalogText;
  readonly zero: boolean;
}

export interface SystemCardShown {
  readonly name: string;
  readonly family: string;
  readonly nature: ViewText;
  readonly figures: readonly SystemFigure[];
  readonly badges: readonly { readonly kind: FailureBadge | 'neverObserved'; readonly text: CatalogText }[];
}

/** What the list of systems shows for the filter chosen, every text decided. */
export interface SystemsScreen {
  readonly natures: readonly { readonly value: string; readonly label: ViewText }[];
  readonly count: CatalogText;
  readonly empty: CatalogText | null;
  readonly groups: readonly { readonly title: CatalogText; readonly count: CatalogText; readonly cards: readonly SystemCardShown[] }[];
}

export interface FoldShown {
  readonly summary: CatalogText;
  readonly scenarios: readonly { readonly key: string; readonly name: string }[];
}

/** What the sheet of a system shows. */
export interface SystemSheetScreen {
  readonly eyebrow: CatalogText;
  readonly title: string;
  readonly figures: readonly SystemFigure[];
  readonly sections: readonly { readonly title: CatalogText; readonly slices: readonly { readonly name: string; readonly folds: readonly FoldShown[] }[] }[];
  readonly links: readonly { readonly see: 'apis' | 'events'; readonly text: CatalogText }[];
  readonly scenariosTitle: CatalogText;
  readonly scenarios: readonly { readonly key: string; readonly name: string; readonly roles: readonly { readonly role: SystemRole; readonly text: CatalogText }[] }[];
  readonly empty: CatalogText | null;
}

/** A scenario of the model, as the view of the systems reads it. */
export type SystemModelScenario = Omit<SystemViewScenario, 'key'> & ScenarioNaming & { readonly key?: string; readonly feature: string; readonly scenario: string };

export function systemSourceOf(
  scenarios: readonly SystemModelScenario[],
  execution: { readonly byScenario: Readonly<Record<string, { readonly seededStates?: readonly SeededReading[] }>> } | null | undefined,
  systems: readonly ThirdPartyReading[] | undefined,
  declaredSystems: readonly BoxSystemReading[],
): SystemViewSource & { readonly scenarios: readonly (SystemViewScenario & ScenarioNaming)[] } {
  const keyed = scenarios.map((scenario) => ({ ...scenario, key: runKeyOf(scenario) }));
  return {
    scenarios: keyed,
    seededOf: (scenario) => (execution && execution.byScenario[scenario.key] ? (execution.byScenario[scenario.key]!.seededStates ?? []) : []),
    thirdParties: (systems ?? []).map((system) => ({ name: system.name, family: system.family, observed: system.observed })),
    declaredSystems,
  };
}

/** What the systems screen reads in the model the page holds; a front's report has no systems view. */
export interface SystemsInput {
  readonly offered: boolean;
  readonly entries: readonly SystemEntry[];
}

export function systemsInputOf(model: ReportModel): SystemsInput {
  return {
    offered: !isFrontCorpus(model.pages ?? []),
    // Read as the page read them: a scenario of a model the report writes always carries its failures.
    entries: buildSystemEntries(systemSourceOf(model.scenariosWithOneAct as readonly SystemModelScenario[], model.execution, model.systems, declaredSystemsOf(model))),
  };
}

const FAILURE_KEYS: Readonly<Record<FailureBadge, MessageKey>> = { met: 'systems.failure.simulated', missed: 'systems.failure.neverMet', unverified: 'systems.failure.unverified', never: 'systems.failure.never' };

function systemFiguresOf(card: SystemCard): SystemFigure[] {
  const figure = (key: MessageKey, count: number): SystemFigure => ({ value: count, label: { key, params: { count } }, zero: count === 0 });
  return [figure('systems.stat.scenarios', card.scenarios), figure('systems.stat.prepared', card.prepared), figure('systems.stat.verified', card.verified), figure('systems.stat.down', card.down)];
}

export function systemsScreenOf(entries: readonly SystemEntry[], filter: { readonly text: string; readonly family: string }, owedFamilies: readonly string[], familySaid: (family: string) => ViewText): SystemsScreen {
  const cards = systemCardsOf(entries, filter, owedFamilies);
  return {
    natures: [{ value: '', label: { key: 'explore.facet.all' } }, ...systemFamiliesOf(entries).map((family) => ({ value: family, label: familySaid(family) }))],
    count: { key: 'systems.found', params: { count: cards.found } },
    empty: cards.found === 0 ? { key: 'systems.none' } : null,
    groups:
      cards.found === 0
        ? []
        : cards.groups.map(({ group, cards: members }) => ({
            title: { key: `systems.group.${group}` },
            count: { key: 'systems.count', params: { count: members.length } },
            cards: members.map((card) => ({
              name: card.name,
              family: card.family,
              nature: familySaid(card.family),
              figures: systemFiguresOf(card),
              badges: [
                ...(card.failureBadge === undefined ? [] : [{ kind: card.failureBadge, text: { key: FAILURE_KEYS[card.failureBadge] } }]),
                ...(card.neverObserved ? [{ kind: 'neverObserved' as const, text: { key: 'systems.neverObserved' } as CatalogText }] : []),
              ],
            })),
          })),
  };
}

export function systemSheetScreenOf(entry: SystemEntry, detail: SystemDetail, context: SystemSheetContext, owedFamilies: readonly string[], familySaid: (family: string) => ViewText): SystemSheetScreen {
  const sheet = systemSheetOf(entry, detail, context);
  const named = (key: NamedKey): { key: string; name: string } => ({ key: key.key, name: key.name !== undefined ? key.name : key.key });
  const foldOf = (key: MessageKey, keys: readonly NamedKey[]): FoldShown[] => (keys.length === 0 ? [] : [{ summary: { key, params: { count: keys.length } }, scenarios: keys.map(named) }]);
  return {
    eyebrow: { key: 'systems.dialog.eyebrow', params: { family: familySaid(entry.family) } as CatalogText['params'] },
    title: entry.name,
    figures: systemFiguresOf(systemCardOf(entry, owedFamilies)),
    sections: sheet.sections.map((section) => ({
      title: { key: section.title },
      slices: section.slices
        ? section.slices.map((slice) => ({ name: slice.name, folds: [...foldOf('systems.preparedBy', slice.preparedBy), ...foldOf('systems.verifiedBy', slice.verifiedBy)] }))
        : (section.usages ?? []).map((usage) => ({ name: usage.name, folds: foldOf('systems.usedBy', usage.usedBy) })),
    })),
    links: [...(sheet.seeApis ? [{ see: 'apis' as const, text: { key: 'systems.seeApis' } as CatalogText }] : []), ...(sheet.seeEvents ? [{ see: 'events' as const, text: { key: 'systems.seeEvents' } as CatalogText }] : [])],
    scenariosTitle: { key: 'systems.dialog.scenarios', params: { count: sheet.scenarios.length } },
    scenarios: sheet.scenarios.map((scenario) => ({ ...named(scenario), roles: scenario.roles.map((role) => ({ role, text: { key: `systems.role.${role}` } as CatalogText })) })),
    empty: sheet.scenarios.length === 0 ? { key: 'systems.dialog.noScenario' } : null,
  };
}

