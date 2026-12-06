import type { IoCategory } from '@semantic-cucumber/sequence-format';
import { routeMatchesPath, matchDeclaredEndpoint, type DeclaredEndpoint } from './declared-endpoints';
import type { SequenceDiagram, SequenceStep } from './diagram';
import { mailRecipients } from './mail-recipients';
import {
  declaredSystemEffects,
  findRequestEffect,
  operationLeaf,
  publishedEffects,
  pushedFrameEffects,
  readingOf,
  rowsWriteEffects,
  tableWriteEffects,
  type EffectChannel,
  type EffectReference,
  type RequestEffect,
  type ScenarioEffects,
} from './runtime-effects';
import {
  hostOfUrl,
  httpMethodOf,
  httpPathOf,
  inboundMethodOf,
  inboundPathOf,
  measuredHttpPathOf,
  pathOfUrl,
} from './span-http';
import { insertedRows, sqlTable, sqlVerb } from './sql-statement';
import { capitalizeFirst } from '../../support/text/capitalize-first';

/**
 * The sequence diagram as the report draws it, computed once from the run instead of in the
 * browser: which lifelines, which arrows, how each reads and what a click reveals. The page
 * only lays it out.
 */
export interface SequenceView {
  readonly participants: readonly SequenceParticipant[];
  readonly messages: readonly SequenceMessage[];
  /** The drawing order: an entry's return is deferred below everything it contains. */
  readonly rows: readonly SequenceRow[];
  /** Outbound calls tied to no declared system (token checks…): kept out of the use case, never hidden. */
  readonly technical: readonly TechnicalCall[];
}

export type ParticipantKind = 'actor' | 'sut' | 'db' | 'api' | 'mail' | 'bus' | 'dep';

export interface SequenceParticipant {
  readonly name: string;
  readonly label: string;
  readonly kind: ParticipantKind;
}

export interface SequenceMessage {
  /** Participant indexes. */
  readonly from: number;
  readonly to: number;
  readonly label: string;
  readonly category: IoCategory;
  /** Index of the step in the scenario's `sequence.steps`. */
  readonly step: number;
  readonly detail: MessageDetail;
  /** How the run read the effect this arrow produced or consumed; absent for a read or the entry. */
  readonly effect?: EffectChannel;
  /** The status the application answered the request of the scenario, when the trace has it. */
  readonly answered?: number;
}

export type RowKind = 'call' | 'return' | 'roundtrip' | 'oneway' | 'self';

export interface SequenceRow {
  readonly kind: RowKind;
  readonly message: number;
}

export interface TechnicalCall {
  readonly step: number;
  readonly path: string;
}

/** What a click on an arrow shows, most use-case-relevant payload first. */
export type MessageDetail =
  | { readonly kind: 'entry'; readonly request: number }
  | { readonly kind: 'message'; readonly direction: 'received' | 'emitted'; readonly topic: string }
  | { readonly kind: 'rows'; readonly rows: readonly Record<string, unknown>[] }
  | { readonly kind: 'effects'; readonly effects: readonly EffectReference[] }
  | { readonly kind: 'span'; readonly declared?: { readonly system: string; readonly description: string } };

export interface SequenceViewInput {
  readonly sequence: SequenceDiagram;
  readonly effects: ScenarioEffects;
  /** The entry exchanges the lib captured as the SUT's caller. */
  readonly requests: readonly { readonly method: string; readonly path: string }[];
  readonly endpoints: readonly DeclaredEndpoint[];
  readonly project?: string | null;
  readonly actor?: string;
  readonly action?: string;
}

interface ResolvedStep {
  readonly step: SequenceStep;
  readonly index: number;
  readonly endpoint?: DeclaredEndpoint;
  readonly requestEffect?: RequestEffect;
}

const DEFAULT_SUT = 'SUT';

const isMessaging = (category: IoCategory): boolean =>
  category === 'messaging.publish' || category === 'messaging.consume';

function resolveStep(step: SequenceStep, index: number, input: SequenceViewInput): ResolvedStep {
  if (step.category !== 'http.out') return { step, index };
  const endpoint = matchDeclaredEndpoint(input.endpoints, httpMethodOf(step), httpPathOf(step));
  const requestEffect = findRequestEffect(input.effects, httpMethodOf(step) || undefined, httpPathOf(step));
  return {
    step,
    index,
    ...(endpoint !== undefined ? { endpoint } : {}),
    ...(requestEffect !== undefined ? { requestEffect } : {}),
  };
}

function isTechnical(resolved: ResolvedStep): boolean {
  return resolved.step.category === 'http.out' && !resolved.endpoint && !resolved.requestEffect;
}

/** The declared system when recognized (by route, or by runtime effect), else host, base or bus. */
function participantOf({ step, endpoint, requestEffect }: ResolvedStep): string {
  if (step.category === 'http.out') {
    if (endpoint) return endpoint.backend || endpoint.view;
    if (requestEffect) {
      const effect = requestEffect.effect;
      return String(effect.systemKey || effect.system || '').split(/[: ]/)[0] || 'mail';
    }
    return hostOfUrl(step.target) || 'dependency';
  }
  // One physical database = one lifeline, named by its real schema.
  if (step.category === 'db') return step.target || 'database';
  // One broker = one lifeline; the topic belongs to the click detail, not to a column.
  if (isMessaging(step.category)) return String(step.attributes['messaging.system'] || 'kafka');
  return step.target || 'dependency';
}

function labelOf({ step, endpoint, requestEffect }: ResolvedStep, input: SequenceViewInput): string {
  const attributes = step.attributes;
  if (step.category === 'http.in') return input.action || step.name || '';
  if (step.category === 'http.out') {
    if (endpoint) return endpoint.description;
    if (requestEffect) {
      const operation = operationLeaf(requestEffect.effect);
      const recipients = mailRecipients(requestEffect.request?.body);
      return recipients.length > 0 ? `${operation} → ${recipients.join(', ')}` : operation;
    }
    return `${step.name || ''} ${attributes['url.path'] || pathOfUrl(step.target || '')}`.trim();
  }
  // socket.io names its span after the namespace (`send /`): the pushed event reads better.
  if (isMessaging(step.category)) {
    return String(attributes['messaging.socket.io.event_name'] || step.name || step.category);
  }
  if (step.category === 'db') {
    const verb = sqlVerb(attributes, step.name).toUpperCase();
    const table = sqlTable(attributes);
    return table ? `${verb} ${table}` : verb || step.name || 'database';
  }
  return step.name || step.category;
}

/** Matched by method + concrete path; the SUT's span path may carry a base-URL prefix. */
function entryRequestIndex(step: SequenceStep, input: SequenceViewInput): number {
  const method = inboundMethodOf(step);
  const path = inboundPathOf(step);
  const sameMethod = input.requests.findIndex(
    (request) => (!method || String(request.method ?? "").toUpperCase() === method) && routeMatchesPath(request.path, path),
  );
  return sameMethod >= 0 ? sameMethod : input.requests.findIndex((request) => routeMatchesPath(request.path, path));
}

function boxEffectsOf({ step, endpoint, requestEffect }: ResolvedStep, input: SequenceViewInput): EffectReference[] {
  const attributes = step.attributes;
  if (step.category === 'http.out') {
    if (endpoint) {
      return declaredSystemEffects(
        input.effects,
        endpoint.system,
        httpMethodOf(step) || undefined,
        measuredHttpPathOf(step),
      );
    }
    return requestEffect ? [requestEffect.reference] : [];
  }
  const pushedEvent = attributes['messaging.socket.io.event_name'];
  if (step.category === 'messaging.publish' && pushedEvent) return pushedFrameEffects(input.effects, String(pushedEvent));
  if (step.category === 'db') {
    const table = sqlTable(attributes);
    return table ? tableWriteEffects(input.effects, sqlVerb(attributes, step.name), table) : [];
  }
  return [];
}

/**
 * The effects an arrow is tied to, whatever its detail shows: a call by its box, a write by the rows it
 * wrote or else its table, a publication by its topic. A read is tied to none.
 */
function effectsOfArrow(resolved: ResolvedStep, input: SequenceViewInput): EffectReference[] {
  const { step } = resolved;
  if (step.category === 'messaging.publish' && !step.attributes['messaging.socket.io.event_name']) {
    return publishedEffects(input.effects, String(step.attributes['messaging.destination.name'] || step.target || step.name || ''));
  }
  if (step.category === 'db') {
    const rows = insertedRows(step.attributes, step.name);
    if (rows) {
      const written = rowsWriteEffects(input.effects, rows);
      if (written.length > 0) return written;
    }
  }
  return boxEffectsOf(resolved, input);
}

function answeredStatusOf(step: SequenceStep): { readonly answered?: number } {
  const status = step.attributes['http.response.status_code'];
  return step.category === 'http.in' && typeof status === 'number' ? { answered: status } : {};
}

function withReading(reading: EffectChannel | undefined): { readonly effect?: EffectChannel } {
  return reading === undefined ? {} : { effect: reading };
}

function detailOf(resolved: ResolvedStep, input: SequenceViewInput): MessageDetail {
  const { step, endpoint } = resolved;
  const attributes = step.attributes;
  // What the test sent the SUT and what it answered: OTel keeps no body, the lib does.
  if (step.category === 'http.in') {
    const request = entryRequestIndex(step, input);
    if (request >= 0) return { kind: 'entry', request };
  }
  if (isMessaging(step.category) && attributes['messaging.message.body'] !== undefined) {
    return {
      kind: 'message',
      direction: step.category === 'messaging.consume' ? 'received' : 'emitted',
      topic: String(attributes['messaging.destination.name'] || step.target || ''),
    };
  }
  // An INSERT's own values beat the table-wide change-set of the box: exact attribution.
  const rows = insertedRows(attributes, step.name);
  if (rows) return { kind: 'rows', rows };
  const effects = boxEffectsOf(resolved, input);
  if (effects.length > 0) return { kind: 'effects', effects };
  return endpoint
    ? { kind: 'span', declared: { system: endpoint.system, description: endpoint.description } }
    : { kind: 'span' };
}

function participantKindOf(
  name: string,
  shown: readonly ResolvedStep[],
  actor: string,
  sut: string,
): ParticipantKind {
  if (name === actor) return 'actor';
  if (name === sut) return 'sut';
  const first = shown.find((resolved) => participantOf(resolved) === name);
  if (!first) return 'dep';
  if (first.step.category === 'db') return 'db';
  if (first.step.category === 'http.out') return !first.endpoint && first.requestEffect ? 'mail' : 'api';
  if (isMessaging(first.step.category)) return 'bus';
  return 'dep';
}

/** Capitalized only when a plain word (a proper name); a technical identifier stays verbatim. */
// A scenario an event starts has no actor, and its lifeline still needs a caller: the reader's language names it.
const UNNAMED_ACTOR = '';

export function isUnnamedActor(participant: { readonly kind: string; readonly name: string }): boolean {
  return participant.kind === 'actor' && participant.name === UNNAMED_ACTOR;
}

export function participantLabel(name: string): string {
  if (!name || !/^[a-zà-ÿ]+$/i.test(name)) return name;
  return capitalizeFirst(name);
}

interface Arrow {
  readonly from: string;
  readonly to: string;
  readonly resolved: ResolvedStep;
}

function arrowOf(resolved: ResolvedStep, actor: string, sut: string): Arrow {
  const category = resolved.step.category;
  if (category === 'http.in') return { from: actor, to: sut, resolved };
  if (category === 'messaging.consume') return { from: participantOf(resolved), to: sut, resolved };
  return { from: sut, to: participantOf(resolved), resolved };
}

/**
 * Only the scenario's trigger (source of the first entry) reads left of the SUT; everything else
 * appears in order of first use. A broker the SUT later consumes back from stays on the right.
 */
function orderParticipants(arrows: readonly Arrow[], sut: string): string[] {
  const trigger = arrows.find((arrow) => arrow.to === sut && arrow.from !== sut);
  const names = trigger ? [trigger.from, sut] : [sut];
  for (const arrow of arrows) {
    if (!names.includes(arrow.from)) names.push(arrow.from);
    if (!names.includes(arrow.to)) names.push(arrow.to);
  }
  return names;
}

const startOf = (message: SequenceMessage, steps: readonly SequenceStep[]): bigint => {
  try {
    return BigInt(steps[message.step]?.startUnixNano ?? '0');
  } catch {
    return 0n;
  }
};

/**
 * Only an entry CONTAINS other exchanges, so only its return is deferred below them; an
 * outbound call is a leaf whose return sits right under it. Containment is read on time:
 * a call starting within the entry's interval belongs to it.
 */
function layoutRows(messages: readonly SequenceMessage[], steps: readonly SequenceStep[]): SequenceRow[] {
  const ordered = (indexes: number[]): number[] =>
    [...indexes].sort((a, b) => {
      const difference = startOf(messages[a]!, steps) - startOf(messages[b]!, steps);
      return difference < 0n ? -1 : difference > 0n ? 1 : 0;
    });
  const all = messages.map((_, index) => index);
  const entries = ordered(all.filter((index) => messages[index]!.category === 'http.in'));
  const others = all.filter((index) => messages[index]!.category !== 'http.in');
  const exchange = (index: number): SequenceRow => {
    const message = messages[index]!;
    if (isMessaging(message.category)) return { kind: 'oneway', message: index };
    return { kind: message.from === message.to ? 'self' : 'roundtrip', message: index };
  };

  const rows: SequenceRow[] = [];
  const placed = new Set<number>();
  for (const entry of entries) {
    rows.push({ kind: 'call', message: entry });
    const start = startOf(messages[entry]!, steps);
    let end: bigint;
    try {
      end = BigInt(steps[messages[entry]!.step]?.endUnixNano ?? '0');
    } catch {
      end = 0n;
    }
    const contained = others.filter((index) => {
      const at = startOf(messages[index]!, steps);
      return !placed.has(index) && at >= start && at <= end;
    });
    for (const index of ordered(contained)) {
      placed.add(index);
      rows.push(exchange(index));
    }
    rows.push({ kind: 'return', message: entry });
  }
  // Outside any entry (event-driven scenario, partial trace): plain time order.
  for (const index of ordered(others.filter((index) => !placed.has(index)))) rows.push(exchange(index));
  return rows;
}

export function buildSequenceView(input: SequenceViewInput): SequenceView | undefined {
  const steps = input.sequence.steps;
  if (steps.length === 0) return undefined;
  const actor = input.actor ?? UNNAMED_ACTOR;
  const sut = input.project || DEFAULT_SUT;

  const resolved = steps.map((step, index) => resolveStep(step, index, input));
  const shown = resolved.filter((candidate) => !isTechnical(candidate));
  const technical = resolved
    .filter(isTechnical)
    .map(({ step, index }) => ({ step: index, path: String(step.attributes['url.path'] || pathOfUrl(step.target || '')) }));
  if (shown.length === 0) return { participants: [], messages: [], rows: [], technical };

  const arrows = shown.map((candidate) => arrowOf(candidate, actor, sut));
  const names = orderParticipants(arrows, sut);
  const messages: SequenceMessage[] = arrows.map((arrow) => ({
    from: names.indexOf(arrow.from),
    to: names.indexOf(arrow.to),
    label: labelOf(arrow.resolved, input),
    category: arrow.resolved.step.category,
    step: arrow.resolved.index,
    detail: detailOf(arrow.resolved, input),
    ...withReading(readingOf(effectsOfArrow(arrow.resolved, input))),
    ...answeredStatusOf(arrow.resolved.step),
  }));

  return {
    participants: names.map((name) => ({
      name,
      label: participantLabel(name),
      kind: participantKindOf(name, shown, actor, sut),
    })),
    messages,
    rows: layoutRows(messages, steps),
    technical,
  };
}
