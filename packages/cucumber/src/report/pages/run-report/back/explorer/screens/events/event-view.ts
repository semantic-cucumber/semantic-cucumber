import { runKeyOf } from '../../../../../../../vocabulary/scenario-identity';
import { listed, catalogText, type ViewText, type CatalogText } from '../../../../../../../support/view-text';
import type { SystemDown } from '../../../../../../../model/dependencies/dependency-outage';
import type { ReportModel } from '../../../../../../../model/judgements/project/model';
import { capitalizeFirst } from '../../../../../../../support/text/capitalize-first';

/**
 * What the Explorer's Events view shows: the declared events as cards grouped by producer, the text
 * filter over them, and on a click its reactions and the scenarios that receive it, each with the payloads that went in or out.
 */

interface EventCaseReading {
  readonly kind: string;
  readonly expected: boolean;
  readonly covered: boolean;
  readonly scenarios: number;
}

export interface EventReading {
  readonly id: string;
  readonly topic: string;
  readonly bus?: string;
  readonly domain: string;
  readonly producer?: string;
  readonly scenarios: number;
  readonly useCases: readonly string[];
  readonly covered: boolean;
}

export interface UseCaseOfEventReading {
  readonly name: string;
  readonly eventCases?: readonly EventCaseReading[];
}

/** A use case an event triggers, as its card shows it: its expected event cases, how many covered. */
export interface UseCaseSummary {
  readonly name: string;
  readonly covered: number;
  readonly expected: number;
}

export interface EventProducerGroup<Event extends EventReading> {
  /** Absent for the events an action declares: no producer declares them. */
  readonly producer?: string;
  readonly events: Event[];
}

/** Producers in alphabetical order, the events no producer declares last: an event belongs to who publishes it. */
export function groupEventsByProducer<Event extends EventReading>(events: readonly Event[]): EventProducerGroup<Event>[] {
  const producers = [...new Set(events.map((event) => event.producer))];
  return producers
    .sort((left, right) => (left === undefined ? 1 : right === undefined ? -1 : left.localeCompare(right)))
    .map((producer) => ({
      ...(producer === undefined ? {} : { producer }),
      events: events.filter((event) => event.producer === producer).sort((left, right) => left.id.localeCompare(right.id)),
    }));
}

export function filterEvents<Event extends EventReading>(events: readonly Event[], text: string): Event[] {
  const needle = text.trim().toLowerCase();
  if (needle === '') return [...events];
  return events.filter((event) => [event.id, event.topic, event.bus ?? '', event.domain, event.producer ?? ''].some((field) => field.toLowerCase().includes(needle)));
}

/** The use cases an event triggers, in its order, each with its expected cases counted: a zero shows the gap. */
export function useCasesOfEvent(event: EventReading, useCases: readonly UseCaseOfEventReading[]): UseCaseSummary[] {
  // An older model lists no use case of its events.
  return (event.useCases ?? []).map((name) => {
    const expected = (useCases.find((useCase) => useCase.name === name)?.eventCases ?? []).filter((eventCase) => eventCase.expected);
    return { name, covered: expected.filter((eventCase) => eventCase.covered).length, expected: expected.length };
  });
}

export interface EventScenarioReading {
  readonly key: string;
  readonly events: readonly string[];
  readonly case?: string | null;
  readonly failures: readonly SystemDown[];
}

/** A scenario receiving the event, its case and the dependencies it makes fail. */
export interface EventReceiver {
  readonly key: string;
  readonly case?: string;
  readonly failingSystems: readonly string[];
}

const EVENT_CASE_ORDER = ['nominal', 'inputDown', 'ignored'];

/** The scenarios that receive the event, nominal first: the sheet of the event offers their Box. */
export function eventReceivers(eventId: string, scenarios: readonly EventScenarioReading[]): EventReceiver[] {
  const rankOf = (eventCase: string | null | undefined): number => {
    const rank = EVENT_CASE_ORDER.indexOf(eventCase ?? '');
    return rank === -1 ? EVENT_CASE_ORDER.length : rank;
  };
  return scenarios
    .filter((scenario) => scenario.events.includes(eventId))
    .sort((left, right) => rankOf(left.case) - rankOf(right.case))
    .map((scenario) => ({
      key: scenario.key,
      ...(scenario.case ? { case: scenario.case } : {}),
      failingSystems: [...new Set(scenario.failures.filter((failure) => failure.outage !== 'missed').map((failure) => failure.system))],
    }));
}

export interface UseCaseOfEvent extends UseCaseSummary {
  readonly complete: boolean;
}

export interface EventCard {
  readonly id: string;
  readonly topic: string;
  readonly bus?: string;
  readonly neverReceived: boolean;
  /** Absent for an event never received: its card shows no figure. */
  readonly scenarios?: number;
  readonly noUseCase: boolean;
  readonly useCases: readonly UseCaseOfEvent[];
}

export interface EventCardGroup {
  /** Absent for the events an action declares: no producer declares them. */
  readonly producer?: string;
  readonly events: readonly EventCard[];
}

export interface EventCards {
  readonly found: number;
  readonly groups: readonly EventCardGroup[];
}

export interface NamedScenarioReading extends EventScenarioReading {
  readonly label?: string;
  readonly scenario?: string;
}

export type ReceiverTrial = { readonly down: readonly string[] } | { readonly case: string };

export interface EventSheetReceiver {
  readonly key: string;
  /** Absent when the model lacks the scenario: the page shows its key. */
  readonly name?: string;
  readonly trial?: ReceiverTrial;
}

export interface EventSheet {
  readonly receivers: readonly EventSheetReceiver[];
  readonly coveredCases: number;
  readonly expectedCases: number;
  readonly useCases: readonly UseCaseOfEvent[];
}

/** What the list of events reads in the model the page holds. */
export interface EventsInput {
  readonly events: readonly EventReading[];
  readonly useCases: readonly UseCaseOfEventReading[];
}

export function eventsInputOf(model: ReportModel): EventsInput {
  return { events: model.events ?? [], useCases: model.actions };
}

export function offersEventsView(events: readonly EventReading[] | undefined): boolean {
  return events !== undefined && events.length > 0;
}

/** A use case with no expected case is never complete: a zero shows the gap. */
function useCasesOfEventCard(event: EventReading, useCases: readonly UseCaseOfEventReading[]): UseCaseOfEvent[] {
  return useCasesOfEvent(event, useCases).map((summary) => ({ ...summary, complete: summary.expected > 0 && summary.covered === summary.expected }));
}

export function eventCardsOf(events: readonly EventReading[], useCases: readonly UseCaseOfEventReading[], text: string): EventCards {
  const shown = filterEvents(events, text);
  return {
    found: shown.length,
    groups: groupEventsByProducer(shown).map((group) => ({
      ...(group.producer === undefined ? {} : { producer: group.producer }),
      events: group.events.map((event) => ({
        id: event.id,
        topic: event.topic,
        ...(event.bus === undefined ? {} : { bus: event.bus }),
        neverReceived: !event.covered,
        ...(event.covered ? { scenarios: event.scenarios } : {}),
        noUseCase: (event.useCases ?? []).length === 0,
        useCases: useCasesOfEventCard(event, useCases),
      })),
    })),
  };
}

function addressSaid({ bus, topic }: { readonly bus?: string; readonly topic: string }): CatalogText {
  return bus === undefined ? { key: 'events.topic', params: { topic } } : { key: 'events.busTopic', params: { bus, topic } };
}

export function eventSheetOf(event: EventReading, useCases: readonly UseCaseOfEventReading[], scenarios: readonly NamedScenarioReading[]): EventSheet {
  const byKey = new Map(scenarios.map((scenario) => [scenario.key, scenario]));
  const summaries = useCasesOfEventCard(event, useCases);
  return {
    receivers: eventReceivers(event.id, scenarios).map((receiver) => {
      const scenario = byKey.get(receiver.key);
      const name = scenario?.label || scenario?.scenario;
      return { key: receiver.key, ...(name ? { name } : {}), ...trialOf(receiver) };
    }),
    coveredCases: summaries.reduce((sum, summary) => sum + summary.covered, 0),
    expectedCases: summaries.reduce((sum, summary) => sum + summary.expected, 0),
    useCases: summaries,
  };
}

/** A named system says more than the generic case: « orderApi down » replaces « dependency down ». */
function trialOf(receiver: EventReceiver): { readonly trial?: ReceiverTrial } {
  if (receiver.case === 'inputDown' && receiver.failingSystems.length > 0) return { trial: { down: receiver.failingSystems } };
  return receiver.case ? { trial: { case: receiver.case } } : {};
}

export interface UseCaseRowShown {
  readonly name: string;
  readonly count: string;
  readonly complete: boolean;
}

export interface EventCardShown {
  readonly id: string;
  readonly topic: CatalogText;
  readonly figure: { readonly value: number; readonly label: CatalogText } | null;
  readonly badges: readonly CatalogText[];
  readonly useCases: readonly UseCaseRowShown[];
}

/** What the list of events shows for a text typed in its filter, every text decided. */
export interface EventsScreen {
  readonly count: CatalogText;
  readonly empty: CatalogText | null;
  readonly groups: readonly { readonly producer: ViewText; readonly count: CatalogText; readonly cards: readonly EventCardShown[] }[];
}

/** What the sheet of an event shows. */
export interface EventSheetScreen {
  readonly eyebrow: CatalogText;
  readonly title: string;
  readonly meta: CatalogText;
  readonly figures: readonly { readonly value: string; readonly label: CatalogText }[];
  readonly useCases: readonly UseCaseRowShown[];
  readonly receivers: readonly { readonly key: string; readonly label: ViewText }[];
  readonly empty: CatalogText | null;
}

/** A scenario of the model, as the sheet of an event names it. */
export interface EventSheetScenario extends Omit<NamedScenarioReading, 'key'> {
  readonly key?: string;
  readonly feature: string;
  readonly scenario: string;
}

export function eventsScreenOf(events: readonly EventReading[], useCases: readonly UseCaseOfEventReading[], text: string): EventsScreen {
  const cards = eventCardsOf(events, useCases, text);
  const useCaseRow = (summary: UseCaseOfEvent): UseCaseRowShown => ({ name: summary.name, count: `${summary.covered} / ${summary.expected}`, complete: summary.complete });
  return {
    count: { key: 'events.found', params: { count: cards.found } },
    empty: cards.found === 0 ? { key: 'events.noMatch' } : null,
    groups:
      cards.found === 0
        ? []
        : cards.groups.map((group) => ({
            producer: group.producer === undefined ? { key: 'events.noProducer' } : group.producer,
            count: { key: 'events.count', params: { count: group.events.length } },
            cards: group.events.map((card) => ({
              id: card.id,
              topic: addressSaid(card),
              figure: card.scenarios === undefined ? null : { value: card.scenarios, label: { key: 'systems.stat.scenarios', params: { count: card.scenarios } } },
              badges: [...(card.neverReceived ? [{ key: 'events.neverReceived' } as CatalogText] : []), ...(card.noUseCase ? [{ key: 'events.noUseCase' } as CatalogText] : [])],
              useCases: card.useCases.map(useCaseRow),
            })),
          })),
  };
}

export function eventSheetScreenOf(event: EventReading, useCases: readonly UseCaseOfEventReading[], scenarios: readonly EventSheetScenario[], caseSaid: (kind: string) => ViewText): EventSheetScreen {
  const keyed = scenarios.map((scenario) => ({ ...scenario, key: runKeyOf(scenario) }));
  const sheet = eventSheetOf(event, useCases, keyed);
  const producer: ViewText = event.producer === undefined ? { key: 'events.noProducer' } : event.producer;
  const labelOf = (receiver: EventSheetReceiver): ViewText => {
    const name = receiver.name !== undefined ? capitalizeFirst(receiver.name) : receiver.key;
    const trial = receiver.trial;
    if (trial === undefined) return name;
    const said: ViewText = 'down' in trial ? listed(trial.down.map((system) => catalogText('events.systemDown', { system })), 'comma') : caseSaid(trial.case);
    return catalogText('events.receiver.trial', { name, trial: said });
  };
  return {
    eyebrow: { key: 'events.dialog.eyebrow', params: { producer } as CatalogText['params'] },
    title: event.id,
    meta: addressSaid(event),
    figures: [
      { value: String(sheet.receivers.length), label: { key: 'events.figure.scenarios', params: { count: sheet.receivers.length } } },
      { value: `${sheet.coveredCases} / ${sheet.expectedCases}`, label: { key: 'events.figure.cases' } },
    ],
    useCases: sheet.useCases.map((summary) => ({ name: summary.name, count: `${summary.covered} / ${summary.expected}`, complete: summary.complete })),
    receivers: sheet.receivers.map((receiver) => ({ key: receiver.key, label: labelOf(receiver) })),
    empty: sheet.receivers.length === 0 ? { key: 'events.neverReceived' } : null,
  };
}
