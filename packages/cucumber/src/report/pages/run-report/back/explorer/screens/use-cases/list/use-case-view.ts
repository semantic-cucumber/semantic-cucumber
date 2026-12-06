import { httpCodeToneOf, type HttpCodeTone } from '../../../../../../../ui/http-code-tone';
import { domainText } from '../../../../../../../ui/text/domain-label';
import { listed, type Listed, type ViewText, type CatalogText } from '../../../../../../../../support/view-text';
import type { ReportModel } from '../../../../../../../../model/judgements/project/model';
import { scenariosWithOneActOf } from '../../../../../../../../model/judgements/project/migration/scenarios-of-one-act';
import { ACTOR_SEGMENTS, actorSegmentOf, type ActorSegment } from '../../../../../../../ui/actor-kinds';

/**
 * What the Explorer's list of use cases shows: its facets, the use cases they keep, grouped by domain, each as a card.
 */

export interface UseCaseReading {
  readonly name: string;
  readonly domain: string;
  readonly constant?: string | null;
  readonly rights: readonly { readonly actor: string }[];
  readonly dependencies: readonly { readonly family?: string; readonly system: string }[];
  readonly effects: readonly { readonly family: string; readonly system: string; readonly label: string; readonly generic?: boolean }[];
  readonly branches: readonly { readonly outcomes: readonly string[] }[];
  /** Present only on a use case an event triggers. */
  readonly eventCases?: readonly unknown[];
}

export interface UseCaseScenarioReading {
  readonly actions: readonly string[];
}

export type { ActorSegment };

export interface ActorFacetGroup {
  readonly segment: ActorSegment;
  readonly actors: readonly { readonly actor: string; readonly useCases: number }[];
}

export interface ActorFacet {
  readonly groups: readonly ActorFacetGroup[];
  /** The use cases an event triggers; none, and the facet offers no such choice. */
  readonly triggeredByEvent: number;
}

export type GroupCheck = 'all' | 'some' | 'none';

export interface ActorFacetState {
  readonly label: CatalogText | { readonly actor: string };
  readonly groups: Readonly<Partial<Record<ActorSegment, GroupCheck>>>;
}

export interface UseCaseFilter {
  readonly actors: readonly string[];
  readonly byEvent: boolean;
  readonly api: string;
  readonly domain: string;
  readonly sendsMail: boolean;
  readonly emitsEvent: boolean;
  readonly text: string;
}

export interface OutcomeCode {
  readonly code: string;
  readonly tone: HttpCodeTone;
}

export interface EffectBadge {
  /** A partner shows its system; any other effect, its family. */
  readonly badge: { readonly system: string } | { readonly family: string };
  readonly label: string;
  readonly generic: boolean;
}

export interface UseCaseCard {
  readonly name: string;
  /** Absent without a constant: the card says the raw HTTP verb, and asks to name it. */
  readonly constant?: string;
  readonly scenarios: number;
  readonly outcomes: readonly OutcomeCode[];
  readonly toName: boolean;
  readonly effects: readonly EffectBadge[];
  readonly actors: readonly string[];
}

export interface UseCaseDomain {
  readonly domain: string;
  readonly cards: readonly UseCaseCard[];
}

export interface UseCaseList {
  readonly found: number;
  /** The scenarios without a use case, the incomplete view measuring them; zero, and the count says nothing more. */
  readonly withoutUseCase: number;
  readonly domains: readonly UseCaseDomain[];
}

function segmentOfActor(actor: string, actorKinds: Readonly<Record<string, string>>): ActorSegment {
  return actorSegmentOf(actorKinds[actor]);
}

/** No actor performs a use case an event triggers: it gets its own entry, so the list covers every use case. */
function triggeredByEventOf(useCase: UseCaseReading): boolean {
  return useCase.eventCases !== undefined;
}

export function actorFacetOf(useCases: readonly UseCaseReading[], actorKinds: Readonly<Record<string, string>>): ActorFacet {
  const actors = [...new Set(useCases.flatMap((useCase) => useCase.rights.map((right) => right.actor)))].sort();
  const useCasesOfActor = (actor: string): number => useCases.filter((useCase) => useCase.rights.some((right) => right.actor === actor)).length;
  return {
    groups: ACTOR_SEGMENTS.map((segment) => ({
      segment,
      actors: actors.filter((actor) => segmentOfActor(actor, actorKinds) === segment).map((actor) => ({ actor, useCases: useCasesOfActor(actor) })),
    })).filter((group) => group.actors.length > 0),
    triggeredByEvent: useCases.filter(triggeredByEventOf).length,
  };
}

export function actorFacetStateOf(facet: ActorFacet, chosen: readonly string[], byEvent: boolean): ActorFacetState {
  const choices = chosen.length + (byEvent ? 1 : 0);
  const label: ActorFacetState['label'] =
    choices === 0
      ? ({ key: 'explore.facet.all' } as CatalogText)
      : choices > 1
        ? ({ key: 'explore.facet.actors', params: { count: choices } } as CatalogText)
        : byEvent
          ? ({ key: 'explore.facet.triggeredByEvent' } as CatalogText)
          : { actor: chosen[0] ?? '' };
  const checkOf = (group: ActorFacetGroup): GroupCheck => {
    const picked = group.actors.filter((entry) => chosen.includes(entry.actor)).length;
    return picked === group.actors.length ? 'all' : picked > 0 ? 'some' : 'none';
  };
  return { label, groups: Object.fromEntries(facet.groups.map((group) => [group.segment, checkOf(group)])) };
}

export function actorsAfterGroupToggleOf(facet: ActorFacet, segment: ActorSegment, chosen: readonly string[]): string[] {
  const members = (facet.groups.find((group) => group.segment === segment)?.actors ?? []).map((entry) => entry.actor);
  const allChosen = members.every((actor) => chosen.includes(actor));
  return allChosen ? chosen.filter((actor) => !members.includes(actor)) : [...new Set([...chosen, ...members])];
}

function partnerDependenciesOf(useCase: UseCaseReading): string[] {
  return useCase.dependencies.filter((dependency) => dependency.family === 'partner').map((dependency) => dependency.system);
}

export function useCaseFacetsOf(useCases: readonly UseCaseReading[]): { readonly apis: readonly string[]; readonly domains: readonly string[] } {
  return { apis: [...new Set(useCases.flatMap(partnerDependenciesOf))].sort(), domains: [...new Set(useCases.map((useCase) => useCase.domain))].sort() };
}

function keptByFilter(useCase: UseCaseReading, filter: UseCaseFilter): boolean {
  const text = filter.text.toLowerCase();
  if ((filter.actors.length > 0 || filter.byEvent) && !(useCase.rights.some((right) => filter.actors.includes(right.actor)) || (filter.byEvent && triggeredByEventOf(useCase))))
    return false;
  if (filter.api && !partnerDependenciesOf(useCase).includes(filter.api)) return false;
  if (filter.domain && useCase.domain !== filter.domain) return false;
  if (filter.sendsMail && !useCase.effects.some((effect) => effect.family === 'mail')) return false;
  if (filter.emitsEvent && !useCase.effects.some((effect) => effect.family === 'event')) return false;
  return !text || (useCase.name + (useCase.constant || '')).toLowerCase().includes(text);
}

export function outcomeCodeOf(code: string): OutcomeCode {
  return { code, tone: httpCodeToneOf(code) };
}

function useCaseCardOf(useCase: UseCaseReading, scenarios: readonly UseCaseScenarioReading[]): UseCaseCard {
  return {
    name: useCase.name,
    ...(useCase.constant ? { constant: useCase.constant } : {}),
    scenarios: scenarios.filter((scenario) => scenario.actions.includes(useCase.name)).length,
    outcomes: [...new Set(useCase.branches.flatMap((branch) => branch.outcomes))].sort().map(outcomeCodeOf),
    toName: !useCase.constant,
    effects: useCase.effects.map((effect) => ({
      badge: effect.family === 'partner' ? { system: effect.system } : { family: effect.family },
      label: effect.label,
      generic: Boolean(effect.generic),
    })),
    actors: [...new Set(useCase.rights.map((right) => right.actor))],
  };
}

export function useCaseListOf(
  useCases: readonly UseCaseReading[],
  scenarios: readonly UseCaseScenarioReading[],
  filter: UseCaseFilter,
  incompleteness: { readonly counts?: Readonly<Record<string, number>> } | null | undefined,
): UseCaseList {
  const kept = useCases.filter((useCase) => keptByFilter(useCase, filter));
  return {
    found: kept.length,
    withoutUseCase: incompleteness?.counts?.['noUseCase'] ?? 0,
    domains: useCaseFacetsOf(useCases)
      .domains.filter((domain) => kept.some((useCase) => useCase.domain === domain))
      .map((domain) => ({ domain, cards: kept.filter((useCase) => useCase.domain === domain).map((useCase) => useCaseCardOf(useCase, scenarios)) })),
  };
}


export interface UseCaseBadgeShown {
  readonly text: ViewText;
  readonly title?: ViewText;
  readonly generic: boolean;
  readonly warn: boolean;
}

export interface UseCaseCardShown {
  readonly name: string;
  readonly sub: ViewText;
  readonly figure: { readonly value: number; readonly label: CatalogText };
  readonly outcomes: readonly OutcomeCode[];
  readonly badges: readonly UseCaseBadgeShown[];
  readonly actors: { readonly label: CatalogText; readonly names: Listed } | null;
}

export interface FacetOption {
  readonly value: string;
  readonly label: ViewText;
  readonly on: boolean;
}

/** What the list of use cases shows for the facets chosen, every text decided. */
export interface UseCasesScreen {
  readonly actors: {
    readonly label: ViewText;
    readonly groups: readonly {
      readonly segment: ActorSegment;
      readonly label: CatalogText;
      readonly check: GroupCheck;
      readonly actors: readonly { readonly actor: string; readonly name: string; readonly count: number; readonly checked: boolean }[];
    }[];
    readonly byEvent: { readonly label: CatalogText; readonly count: number; readonly checked: boolean } | null;
  };
  readonly apis: { readonly label: ViewText; readonly options: readonly FacetOption[] };
  readonly domains: { readonly label: ViewText; readonly options: readonly FacetOption[] };
  readonly count: CatalogText;
  readonly withoutUseCase: CatalogText | null;
  readonly empty: CatalogText | null;
  readonly groups: readonly { readonly title: ViewText; readonly count: CatalogText; readonly cards: readonly UseCaseCardShown[] }[];
}

export interface UseCaseLabels {
  readonly familySaid: (family: string) => ViewText;
  readonly effectLabelSaid: (label: string) => ViewText;
  readonly readableLabel: (identifier: string) => string;
}

// Two operations on one system are two effects and one badge: the card says a text once, starred while one is left to type.
function effectBadgesOf(effects: UseCaseCard['effects'], labels: UseCaseLabels): UseCaseBadgeShown[] {
  const byText = new Map<string, UseCaseCard['effects'][number][]>();
  for (const effect of effects) {
    const said = 'system' in effect.badge ? `system:${effect.badge.system}` : `family:${effect.badge.family}`;
    byText.set(said, [...(byText.get(said) ?? []), effect]);
  }
  return [...byText.values()].map((same) => {
    const badge = same[0]!.badge;
    const titles = [...new Map(same.map((effect) => labels.effectLabelSaid(effect.label)).map((title) => [JSON.stringify(title), title])).values()];
    return {
      text: 'system' in badge ? badge.system : labels.familySaid(badge.family),
      title: titles.length === 1 ? titles[0]! : listed(titles, 'dots'),
      generic: same.some((effect) => effect.generic),
      warn: false,
    };
  });
}

function useCaseCardShownOf(card: UseCaseCard, labels: UseCaseLabels): UseCaseCardShown {
  return {
    name: card.name,
    sub: card.constant !== undefined ? card.constant : { key: 'action.rawHttpVerb' },
    figure: { value: card.scenarios, label: { key: 'systems.stat.scenarios', params: { count: card.scenarios } } },
    outcomes: card.outcomes,
    badges: [
      ...(card.toName ? [{ text: { key: 'action.toName' } as CatalogText, generic: false, warn: true }] : []),
      ...effectBadgesOf(card.effects, labels),
    ],
    actors: card.actors.length > 0 ? { label: { key: 'action.actor' }, names: listed(card.actors, 'comma') } : null,
  };
}

// The labels are given, not imported: the page, which declares this function too, knows no import.
/** What the list of use cases reads in the model the page holds. */
export interface UseCasesInput {
  readonly useCases: readonly UseCaseReading[];
  readonly scenarios: readonly UseCaseScenarioReading[];
  readonly incompleteness: ReportModel['incompleteness'] | undefined;
  readonly actorKinds: Readonly<Record<string, string>>;
}

export function useCasesInputOf(model: ReportModel): UseCasesInput {
  return { useCases: model.actions, scenarios: scenariosWithOneActOf(model), incompleteness: model.incompleteness, actorKinds: model.actorKinds ?? {} };
}

export function useCasesScreenOf(
  useCases: readonly UseCaseReading[],
  scenarios: readonly UseCaseScenarioReading[],
  filter: UseCaseFilter,
  incompleteness: { readonly counts?: Readonly<Record<string, number>> } | null | undefined,
  actorKinds: Readonly<Record<string, string>>,
  labels: UseCaseLabels,
): UseCasesScreen {
  const SEGMENT_KEYS = { human: 'explore.segment.people', system: 'explore.segment.systems', none: 'explore.segment.unclassified' } as const;
  const domainSaid = (domain: string): ViewText => domainText(domain, labels.readableLabel);
  const facetOf = (values: readonly string[], chosen: string, all: CatalogText, say: (value: string) => ViewText) => ({
    label: chosen ? say(chosen) : all,
    options: [{ value: '', label: all, on: chosen === '' }, ...values.map((value) => ({ value, label: say(value), on: value === chosen }))],
  });
  const facet = actorFacetOf(useCases, actorKinds);
  const state = actorFacetStateOf(facet, filter.actors, filter.byEvent);
  const { apis, domains } = useCaseFacetsOf(useCases);
  const list = useCaseListOf(useCases, scenarios, filter, incompleteness);
  return {
    actors: {
      label: 'actor' in state.label ? labels.readableLabel(state.label.actor) : state.label,
      groups: facet.groups.map((group) => ({
        segment: group.segment,
        label: { key: SEGMENT_KEYS[group.segment] },
        check: state.groups[group.segment] ?? 'none',
        actors: group.actors.map((entry) => ({ actor: entry.actor, name: labels.readableLabel(entry.actor), count: entry.useCases, checked: filter.actors.includes(entry.actor) })),
      })),
      byEvent: facet.triggeredByEvent ? { label: { key: 'explore.facet.triggeredByEvent' }, count: facet.triggeredByEvent, checked: filter.byEvent } : null,
    },
    apis: facetOf(apis, filter.api, { key: 'explore.facet.allFeminine' }, (api) => api),
    domains: facetOf(domains, filter.domain, { key: 'explore.facet.all' }, domainSaid),
    count: { key: 'explore.actionsFound', params: { count: list.found } },
    withoutUseCase: list.withoutUseCase ? { key: 'explore.noUseCaseScenarios', params: { count: list.withoutUseCase } } : null,
    empty: list.domains.length === 0 ? { key: 'explore.noAction' } : null,
    groups: list.domains.map((group) => ({
      title: domainSaid(group.domain),
      count: { key: 'common.actions', params: { count: group.cards.length } },
      cards: group.cards.map((card) => useCaseCardShownOf(card, labels)),
    })),
  };
}
