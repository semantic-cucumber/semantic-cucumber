import type { ActionDeclaration } from '../declarations/actions';
import { givesUnreadMessageFactories, readMessageFactoriesByChannel, type EventDeclaration } from '../declarations/events';

interface EventSite {
  readonly file: string;
  readonly line: number;
  readonly event: string;
}

export interface UnknownFactory extends EventSite {
  readonly factory: string;
  readonly declared: readonly string[];
}

export type MissingFactory = EventSite;

export interface UnnamedFactory extends EventSite {
  readonly declared: readonly string[];
}

export interface MessageFactoryProblems {
  /** The events naming a message factory no channel declares. */
  readonly unknownFactories: readonly UnknownFactory[];
  /** The events delivered to the service while no channel declares a factory to shape them. */
  readonly missingFactories: readonly MissingFactory[];
  /** The events delivered without naming a factory, while every channel declares several. */
  readonly unnamedFactories: readonly UnnamedFactory[];
}

export interface EventsOfFile {
  readonly file: string;
  readonly events: readonly EventDeclaration[];
}

interface DeclaredEvent {
  readonly file: string;
  readonly declaration: EventDeclaration;
}

/** What the run would refuse of the message factories, at the first event sent or at loading. */
export function messageFactoryProblems(
  eventsByFile: readonly EventsOfFile[],
  actions: readonly ActionDeclaration[],
  channelSources: readonly string[],
): MessageFactoryProblems {
  const channels = channelSources.flatMap((source) => readMessageFactoriesByChannel(source));
  const declared = [...new Set(channels.flat())];
  const events = eventsByFile.flatMap(({ file, events: declarations }) => declarations.map((declaration) => ({ file, declaration })));
  const delivered = deliveredEvents(events, actions);
  // Factories given through a constant are not read: every verdict that needs their names stays silent.
  const everyFactoryIsRead = !channelSources.some((source) => givesUnreadMessageFactories(source));
  return {
    unknownFactories: declared.length === 0 ? [] : events.flatMap((event) => unknownFactory(event, declared)),
    missingFactories: declared.length === 0 && everyFactoryIsRead ? delivered.map(siteOf) : [],
    unnamedFactories: everyFactoryIsRead && everyChannelDeclaresSeveral(channels) ? delivered.filter(namesNoFactory).map((event) => ({ ...siteOf(event), declared })) : [],
  };
}

/** Only an event a use case is triggered by is shaped by a factory: one the service publishes is observed as it is. */
function deliveredEvents(events: readonly DeclaredEvent[], actions: readonly ActionDeclaration[]): DeclaredEvent[] {
  const triggers = new Set(actions.flatMap((action) => (action.message === undefined ? [] : [action.message])));
  return events.filter(({ declaration }) => triggers.has(declaration.name));
}

function unknownFactory(event: DeclaredEvent, declared: readonly string[]): UnknownFactory[] {
  const { factory } = event.declaration;
  return factory === undefined || declared.includes(factory) ? [] : [{ ...siteOf(event), factory, declared }];
}

// Which channel carries an event is not read: a channel of a single factory leaves the event one to take.
function everyChannelDeclaresSeveral(channels: readonly (readonly string[])[]): boolean {
  return channels.length > 0 && channels.every((factories) => factories.length > 1);
}

function namesNoFactory({ declaration }: DeclaredEvent): boolean {
  return declaration.factory === undefined;
}

function siteOf({ file, declaration }: DeclaredEvent): EventSite {
  return { file, line: declaration.line, event: declaration.id };
}
