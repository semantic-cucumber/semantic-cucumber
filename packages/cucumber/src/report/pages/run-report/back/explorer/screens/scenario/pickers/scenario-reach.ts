import { domainText } from '../../../../../../../ui/text/domain-label';
/**
 * How the report's scenario picker reaches scenarios that no action or event names.
 *
 * The picker was born back-end: a scenario is found through its action or its event.
 * A front scenario has neither — its gesture is a UI step, not an action — so without
 * another way in it would only be reachable through the "richest" shortlist, and most
 * front scenarios would stay invisible. Those scenarios are reached by their domain.
 */

import type { ViewText, CatalogText } from '../../../../../../../../support/view-text';
import { capitalizeFirst } from '../../../../../../../../support/text/capitalize-first';

interface ReachableScenario {
  readonly actions: readonly string[];
  readonly events?: readonly string[];
  readonly domain: string;
}

/** A scenario that neither an action nor a received event lets the picker reach. */
export function isUntriggered(scenario: ReachableScenario): boolean {
  return scenario.actions.length === 0 && (scenario.events ?? []).length === 0;
}

/** The domains holding at least one untriggered scenario, sorted, each listed once. */
export function untriggeredDomains(scenarios: readonly ReachableScenario[]): string[] {
  return [...new Set(scenarios.filter(isUntriggered).map((scenario) => scenario.domain))].sort();
}

export interface PickerScenario extends ReachableScenario {
  readonly label?: string;
  readonly actors: readonly string[];
  readonly inputs: readonly { readonly family: string }[];
  readonly effects: readonly { readonly family: string }[];
  readonly stateChanges?: readonly { readonly family: string }[];
  readonly outcomes?: readonly string[];
  readonly semanticSteps?: number;
}

export interface PickerInput<Scenario extends PickerScenario> {
  readonly scenarios: readonly Scenario[];
  readonly actions: readonly { readonly name: string; readonly domain: string }[];
  readonly events: readonly { readonly id: string }[];
  readonly actorKinds: Readonly<Record<string, string>>;
  /** The events another service emits, in a report of several services: empty otherwise. */
  readonly linkedEventIds: readonly string[];
  readonly hasUnverified: (scenario: Scenario) => boolean;
}

export type PickerSource<Scenario> =
  | { readonly kind: 'rich' }
  | { readonly kind: 'polish' }
  | { readonly kind: 'chemins' }
  | { readonly kind: 'silent' }
  | { readonly kind: 'event'; readonly id: string }
  | { readonly kind: 'domain'; readonly name: string }
  | { readonly kind: 'action'; readonly name: string }
  | { readonly kind: 'pinned'; readonly scenario: Scenario; readonly name: string }
  /** No scenario: lent to a part borrowing the explorer's Box that has none to show. */
  | { readonly kind: 'none' };

export type KindFilter = 'all' | 'event' | 'http';

export interface ScenarioPicker<Scenario> {
  readonly actionsByDomain: readonly { readonly domain: string; readonly actions: readonly string[] }[];
  readonly untriggered: readonly string[];
  readonly events: readonly string[];
  readonly richest: readonly Scenario[];
  readonly toPolish: readonly Scenario[];
  readonly withPaths: readonly Scenario[];
  readonly anyUnverified: boolean;
  readonly offersKindFilter: boolean;
}

export type SpecialSource = 'rich' | 'polish' | 'chemins' | 'silent';

export interface SourceMenu {
  readonly specials: readonly { readonly kind: SpecialSource; readonly on: boolean }[];
  readonly domains: readonly { readonly domain: string; readonly actions: readonly { readonly name: string; readonly on: boolean }[] }[];
  readonly untriggered: readonly { readonly domain: string; readonly on: boolean }[];
  readonly events: readonly { readonly id: string; readonly on: boolean }[];
}

/** A special source names itself by a catalog key; an event, a domain or an action by its name, the page wording it. */
export type SourceLabel = { readonly special: SpecialSource } | { readonly event: string } | { readonly domain: string } | { readonly name: string };

export interface ScenarioRow {
  /** The event it receives first, else HTTP for a scenario that answers codes; absent otherwise. */
  readonly badge?: { readonly event: string } | { readonly http: true };
  readonly name: string;
  readonly unverified: boolean;
  readonly families: readonly string[];
}

function receivesEvent(scenario: ReachableScenario): boolean {
  return Boolean(scenario.events && scenario.events.length);
}

export function scenarioPickerOf<Scenario extends PickerScenario>(input: PickerInput<Scenario>): ScenarioPicker<Scenario> {
  const { scenarios, actorKinds } = input;
  const played = input.actions.filter((action) => scenarios.some((scenario) => scenario.actions.includes(action.name)));
  const byDomain: Record<string, string[]> = {};
  played.forEach((action) => (byDomain[action.domain] ??= []).push(action.name));
  const polishScore = (scenario: Scenario): number => {
    const unclassified = scenario.actors.some((actor) => !actorKinds[actor]) ? 1 : 0;
    return unclassified + Math.max(0, 3 - (scenario.semanticSteps || 0));
  };
  return {
    actionsByDomain: Object.keys(byDomain)
      .sort()
      .map((domain) => ({ domain, actions: (byDomain[domain] ?? []).slice().sort() })),
    untriggered: untriggeredDomains(scenarios),
    events: input.events.map((event) => event.id),
    richest: scenarios
      .slice()
      .sort((left, right) => right.inputs.length + right.effects.length - (left.inputs.length + left.effects.length))
      .slice(0, 15),
    toPolish: scenarios
      .map((scenario) => ({ scenario, score: polishScore(scenario) }))
      .filter((scored) => scored.score > 0)
      .sort((left, right) => right.score - left.score)
      .slice(0, 10)
      .map((scored) => scored.scenario),
    withPaths: scenarios.filter((scenario) => (scenario.events ?? []).some((id) => input.linkedEventIds.includes(id))),
    anyUnverified: scenarios.some(input.hasUnverified),
    offersKindFilter: scenarios.some(receivesEvent) && scenarios.some((scenario) => !receivesEvent(scenario)),
  };
}

export function defaultSourceOf<Scenario>(picker: ScenarioPicker<Scenario>, filter: KindFilter): PickerSource<Scenario> {
  const firstEvent = picker.events[0];
  if (filter === 'event' && firstEvent !== undefined) return { kind: 'event', id: firstEvent };
  const firstDomain = picker.actionsByDomain[0];
  if (firstDomain) return { kind: 'action', name: firstDomain.actions[0] ?? '' };
  const firstUntriggered = picker.untriggered[0];
  return firstUntriggered !== undefined ? { kind: 'domain', name: firstUntriggered } : { kind: 'rich' };
}

export function scenariosOfSource<Scenario extends PickerScenario>(
  input: PickerInput<Scenario>,
  picker: ScenarioPicker<Scenario>,
  source: PickerSource<Scenario>,
  filter: KindFilter,
): Scenario[] {
  const reached = sourceScenariosOf(input, picker, source);
  if (filter === 'event') return reached.filter(receivesEvent);
  if (filter === 'http') return reached.filter((scenario) => !receivesEvent(scenario));
  return reached;
}

function sourceScenariosOf<Scenario extends PickerScenario>(input: PickerInput<Scenario>, picker: ScenarioPicker<Scenario>, source: PickerSource<Scenario>): Scenario[] {
  const { scenarios } = input;
  switch (source.kind) {
    case 'rich':
      return [...picker.richest];
    case 'polish':
      return [...picker.toPolish];
    case 'chemins':
      return [...picker.withPaths];
    case 'silent':
      return scenarios.filter(input.hasUnverified);
    case 'event':
      return scenarios.filter((scenario) => (scenario.events ?? []).includes(source.id));
    case 'domain':
      return scenarios.filter((scenario) => isUntriggered(scenario) && scenario.domain === source.name);
    case 'pinned':
      return [source.scenario];
    case 'action':
      return scenarios.filter((scenario) => scenario.actions.includes(source.name));
    case 'none':
      return [];
  }
}

export function sourceMenuOf<Scenario>(picker: ScenarioPicker<Scenario>, source: PickerSource<Scenario>, filter: KindFilter): SourceMenu {
  const specials: SpecialSource[] = [
    'rich',
    ...(picker.toPolish.length ? (['polish'] as const) : []),
    ...(picker.withPaths.length ? (['chemins'] as const) : []),
    ...(picker.anyUnverified ? (['silent'] as const) : []),
  ];
  const showActions = filter !== 'event';
  return {
    specials: specials.map((kind) => ({ kind, on: source.kind === kind })),
    domains: showActions
      ? picker.actionsByDomain.map((group) => ({ domain: group.domain, actions: group.actions.map((name) => ({ name, on: source.kind === 'action' && source.name === name })) }))
      : [],
    untriggered: showActions ? picker.untriggered.map((domain) => ({ domain, on: source.kind === 'domain' && source.name === domain })) : [],
    events: filter !== 'http' ? picker.events.map((id) => ({ id, on: source.kind === 'event' && source.id === id })) : [],
  };
}

export function sourceLabelOf<Scenario>(source: PickerSource<Scenario>): SourceLabel {
  if (source.kind === 'rich' || source.kind === 'polish' || source.kind === 'chemins' || source.kind === 'silent') return { special: source.kind };
  if (source.kind === 'event') return { event: source.id };
  if (source.kind === 'domain') return { domain: source.name };
  if (source.kind === 'none') return { name: '' };
  return { name: source.name };
}

export function scenarioRowOf<Scenario extends PickerScenario>(scenario: Scenario, hasUnverified: (scenario: Scenario) => boolean): ScenarioRow {
  const firstEvent = scenario.events?.[0];
  return {
    ...(firstEvent !== undefined ? { badge: { event: firstEvent } } : scenario.outcomes && scenario.outcomes.length ? { badge: { http: true } } : {}),
    name: (scenario.label || '').replace(/^\[[^\]]*\]:\s*/, ''),
    unverified: hasUnverified(scenario),
    families: [
      ...new Set([
        ...scenario.inputs.map((input) => input.family),
        ...scenario.effects.map((effect) => effect.family),
        ...(scenario.stateChanges ?? []).map((change) => change.family),
      ]),
    ],
  };
}

export interface PickerLabels<Scenario> {
  readonly readableLabel: (identifier: string) => string;
  readonly statusOf: (scenario: Scenario) => string | undefined;
  readonly statusSaid: (status: string) => ViewText;
}

export interface PickerBadge {
  readonly text: string;
  readonly title: CatalogText;
}

export interface PickerStatus {
  readonly status: string;
  readonly label: ViewText;
}

/** What the scenario picker shows for its state: the source and its menu, the kind filter, the scenarios, every text decided. */
export interface PickerScreen {
  readonly heading: CatalogText;
  readonly source: ViewText;
  readonly menu: {
    readonly specials: readonly { readonly kind: SpecialSource; readonly label: CatalogText; readonly on: boolean }[];
    readonly domains: readonly { readonly domain: string; readonly title: ViewText; readonly actions: readonly { readonly name: string; readonly on: boolean }[] }[];
    readonly untriggered: { readonly title: CatalogText; readonly entries: readonly { readonly domain: string; readonly label: ViewText; readonly on: boolean }[] } | null;
    readonly events: { readonly title: CatalogText; readonly entries: readonly { readonly id: string; readonly on: boolean }[] } | null;
  };
  readonly kinds: readonly { readonly kind: KindFilter; readonly label: ViewText; readonly on: boolean }[] | null;
  readonly chosen: { readonly badge: PickerBadge | null; readonly name: string } | null;
  readonly scenarios: readonly {
    readonly status: PickerStatus | null;
    readonly badge: PickerBadge | null;
    readonly name: string;
    readonly on: boolean;
    readonly unverified: CatalogText | null;
    readonly families: readonly string[];
  }[];
  readonly empty: CatalogText | null;
}

const PICKER_SOURCE_KEYS: Readonly<Record<SpecialSource, CatalogText['key']>> = { rich: 'explore.source.rich', polish: 'explore.source.polish', chemins: 'explore.source.paths', silent: 'explore.source.silent' };
function pickerStatusOf(status: string | undefined, statusSaid: (status: string) => ViewText): PickerStatus | null {
  return status ? { status, label: statusSaid(status) } : null;
}

function pickerBadgeOf(row: ScenarioRow): PickerBadge | null {
  if (row.badge === undefined) return null;
  return 'event' in row.badge ? { text: row.badge.event, title: { key: 'explore.triggeredByEvent' } } : { text: 'HTTP', title: { key: 'explore.httpAction' } };
}

// Without an action played, the pickers reach the scenarios by their domain: the field is named so.
function byDomainOnly(picker: { readonly actionsByDomain: readonly unknown[]; readonly untriggered: readonly unknown[] }): boolean {
  return picker.actionsByDomain.length === 0 && picker.untriggered.length > 0;
}

export function scenarioPickerScreenOf<Scenario extends PickerScenario>(
  input: PickerInput<Scenario>,
  picker: ScenarioPicker<Scenario>,
  state: { readonly source: PickerSource<Scenario>; readonly filter: KindFilter; readonly chosen: number },
  labels: PickerLabels<Scenario>,
): PickerScreen {
  const domainSaid = (domain: string): ViewText => domainText(domain, labels.readableLabel);
  const label = sourceLabelOf(state.source);
  const menu = sourceMenuOf(picker, state.source, state.filter);
  const scenarios = scenariosOfSource(input, picker, state.source, state.filter).map((scenario, index) => {
    const row = scenarioRowOf(scenario, input.hasUnverified);
    return {
      status: pickerStatusOf(labels.statusOf(scenario), labels.statusSaid),
      badge: pickerBadgeOf(row),
      name: capitalizeFirst(row.name),
      on: index === state.chosen,
      unverified: row.unverified ? ({ key: 'explore.source.silent' } as CatalogText) : null,
      families: row.families,
    };
  });
  const chosen = scenarios[state.chosen];
  return {
    heading: { key: byDomainOnly(picker) ? 'explore.scenario.domain' : 'explore.scenario.action' },
    source: 'special' in label ? { key: PICKER_SOURCE_KEYS[label.special] } : 'event' in label ? label.event : 'domain' in label ? domainSaid(label.domain) : label.name,
    menu: {
      specials: menu.specials.map((entry) => ({ kind: entry.kind, label: { key: PICKER_SOURCE_KEYS[entry.kind] }, on: entry.on })),
      domains: menu.domains.map((group) => ({ domain: group.domain, title: domainSaid(group.domain), actions: group.actions })),
      untriggered: menu.untriggered.length === 0 ? null : { title: { key: 'explore.group.byDomain' }, entries: menu.untriggered.map((entry) => ({ domain: entry.domain, label: domainSaid(entry.domain), on: entry.on })) },
      events: menu.events.length === 0 ? null : { title: { key: 'explore.group.events' }, entries: menu.events },
    },
    kinds: picker.offersKindFilter
      ? [
          { kind: 'all', label: { key: 'explore.kind.all' }, on: state.filter === 'all' },
          { kind: 'event', label: { key: 'explore.group.events' }, on: state.filter === 'event' },
          { kind: 'http', label: 'HTTP', on: state.filter === 'http' },
        ]
      : null,
    chosen: chosen === undefined ? null : { badge: chosen.badge, name: chosen.name },
    scenarios,
    empty: scenarios.length === 0 ? { key: 'explore.noScenario' } : null,
  };
}
