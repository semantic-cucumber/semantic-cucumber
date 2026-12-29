import type { CrossServiceEdge } from '../../facts/project/cross-service';
import type { ReportModel } from '../project/model';
import { attributedPublishedEffectsOf, isPushOf, publishedEffectsOf, unattributedPublishedEffectsOf, type PublishedEffect } from '../../facts/project/published-effects';
import type { StepPhase } from '../../facts/run/observed-run';
import { scenariosWithOneActOf } from '../project/migration/scenarios-of-one-act';

/** How far an arrow is proven: by the content of its messages, by the event's name only, or not judged for want of messages. */
export type ProofLevel = 'content' | 'name' | 'unjudged';

/** What a message a receiver's scenario is fed differs in from the nearest one the emitter publishes. */
export interface Mismatch {
  readonly kind: 'missing' | 'extra' | 'type' | 'value';
  readonly path: string;
  readonly expected?: string;
  readonly received?: string;
}

/** A scenario of the receiver, and whether what it is fed is something the emitter publishes in its own tests. */
export interface ReceiverProof {
  readonly title: string;
  readonly useCases: readonly string[];
  readonly status: 'credible' | 'hypothetical' | 'unjudged';
  readonly mismatches: readonly Mismatch[];
  /** The message this scenario received: the one that differs, when one does. */
  readonly received?: string;
  /** The message the emitter published that it is nearest to: the one it was compared with. */
  readonly nearest?: string;
  /** Sent outside a `When.MessageReceived`, to prepare the scenario: the step that sent it. */
  readonly step?: StepPhase;
}

export interface ArrowProof {
  readonly fromService: string;
  readonly toService: string;
  readonly eventId: string;
  readonly level: ProofLevel;
  /** The fields whose value decides which use case of the receiver runs: compared by value, the others by type. */
  readonly deciding: readonly string[];
  readonly receivers: readonly ReceiverProof[];
  /** Not judged: the side whose messages are missing, the emitter's or the receiver's scenarios'. */
  readonly missing?: 'published' | 'received';
  /** No scenario of the emitter sends it in a use case: those whose run sent it attributed to none, which none of them checks. */
  readonly unattributed?: number;
}

/** A message reduced to its leaves: each field's path, its JSON type and its value as written. */
type Fields = ReadonlyMap<string, { readonly type: string; readonly value: string }>;

/** A message the emitter published, as the run kept it. */
interface Published {
  readonly raw: string;
  readonly value: unknown;
}

/**
 * Where the project's message factory put the content the step gave `deliver`: under a field (`at`), or beside
 * fields of its own at the root (`beside`). Learnt from the receiver's own messages, never guessed from a field name.
 */
type Envelope = { readonly at: readonly string[] } | { readonly beside: readonly string[] };

/** A message a receiver's scenario was fed: its content's leaves, and the envelope to take off what the emitter publishes. */
interface Fed {
  readonly raw: string;
  readonly fields: Fields;
  readonly envelope?: Envelope;
}

interface Received {
  readonly title: string;
  readonly useCases: readonly string[];
  readonly messages: readonly Fed[];
  readonly step?: StepPhase;
}

/**
 * What each event arrow of the map proves: the scenarios of its receiver fed a message its emitter publishes
 * in its own tests are credible, the others hypothetical. Two suites played apart meet on the event's name; only the
 * content tells whether the emitter's messages reach the cases the receiver tests.
 */
export function arrowProofsFor(models: readonly ReportModel[], edges: readonly CrossServiceEdge[]): ArrowProof[] {
  const named = (name: string): ReportModel | undefined => models.find((model) => model.project === name);
  return edges.map((edge) => {
    const producer = named(edge.fromService);
    const consumer = named(edge.toService);
    const published = producer === undefined ? [] : publishedMessages(producer, edge.eventId);
    const receivers = consumer === undefined ? [] : receivedBy(consumer, edge.eventId);
    const deciding = decidingFields(receivers);
    const proofs = receivers.map((receiver) => receiverProof(receiver, published, deciding));
    const level = levelOf(proofs);
    const missing = level !== 'unjudged' ? {} : { missing: published.length === 0 ? ('published' as const) : ('received' as const) };
    const unattributed = producer === undefined ? 0 : sentUnattributed(producer, edge.eventId);
    return { fromService: edge.fromService, toService: edge.toService, eventId: edge.eventId, level, deciding, receivers: proofs, ...missing, ...(unattributed === 0 ? {} : { unattributed }) };
  });
}

function levelOf(receivers: readonly ReceiverProof[]): ProofLevel {
  if (receivers.some((receiver) => receiver.status === 'credible')) return 'content';
  return receivers.some((receiver) => receiver.status === 'hypothetical') ? 'name' : 'unjudged';
}

/** What the emitter published of the event in its run: on a bus, the messages its envelope names; a push, by its subject. A mail named after it is no event. */
function publishedMessages(producer: ReportModel, eventId: string): Published[] {
  const isPush = isPushOf(producer);
  const samples = publishedEffectsOf(producer).flatMap((effect) => samplesOf(effect, eventId, isPush));
  return samples.flatMap((raw) => {
    const value = parsed(raw);
    return isRecord(value) ? [{ raw, value }] : [];
  });
}

function samplesOf(effect: PublishedEffect, eventId: string, isPush: (system: string) => boolean): readonly string[] {
  if (isPush(effect.system)) return effect.system.endsWith(`:${eventId}`) ? effect.samples : [];
  if (!effect.system.startsWith('bus:')) return [];
  return effect.samples.filter((sample) => typeOf(sample) === eventId);
}

/** The scenarios of the emitter whose run sent the event attributed to no use case, when none sends it in one: else none. A scenario counts once, whatever its ways of doing. */
function sentUnattributed(producer: ReportModel, eventId: string): number {
  const isPush = isPushOf(producer);
  const sends = (effects: readonly PublishedEffect[]) => effects.some((effect) => samplesOf(effect, eventId, isPush).length > 0);
  const runs = Object.entries(producer.execution?.byScenario ?? {});
  if (runs.some(([, run]) => sends(attributedPublishedEffectsOf(run, isPush)))) return 0;
  const referenceOf = new Map(Object.entries(producer.execution?.variants ?? {}).flatMap(([reference, variants]) => (variants ?? []).map((variant) => [variant.key, reference] as const)));
  return new Set(runs.filter(([, run]) => sends(unattributedPublishedEffectsOf(run, isPush))).map(([key]) => referenceOf.get(key) ?? key)).size;
}

/** The receiver's scenarios fed the event, each with its use cases and the messages its run received; none when the run lacks it. */
function receivedBy(consumer: ReportModel, eventId: string): Received[] {
  const runs = consumer.execution?.byScenario ?? {};
  const scenarios = scenariosWithOneActOf(consumer);
  const fedInWhen = scenarios
    .filter((scenario) => (scenario.events ?? []).includes(eventId))
    .map((scenario) => ({
      title: scenario.scenario,
      useCases: scenario.actions ?? [],
      messages: (runs[scenario.key]?.receivedEvents ?? [])
        .filter((event) => event.id === eventId)
        .flatMap((event) => event.samples.flatMap((raw, index) => fedOf(raw, event.contents?.[index]))),
    }));
  return [...fedInWhen, ...preparedBy(scenarios.filter((scenario) => !(scenario.events ?? []).includes(eventId)), runs, eventId)];
}

/** The scenarios a step sent the event to prepare them, not to play its reception: compared all the same. */
function preparedBy(scenarios: ReportModel['scenarios'], runs: NonNullable<ReportModel['execution']>['byScenario'], eventId: string): Received[] {
  return scenarios.flatMap((scenario) => {
    const sent = (runs[scenario.key]?.sentMessages ?? []).flatMap((message) => (message.id === eventId && message.payload !== undefined ? [{ step: message.step, payload: message.payload }] : []));
    const [first] = sent;
    if (first === undefined) return [];
    return [{ title: scenario.scenario, useCases: scenario.actions ?? [], messages: sent.flatMap((message) => fedOf(message.payload, undefined)), step: first.step }];
  });
}

/**
 * The fields that decide which use case runs: the same value in every scenario of a use case, another in another use
 * case. An identifier changes within a use case, so it never decides; with one use case, nothing does.
 */
function decidingFields(receivers: readonly Received[]): string[] {
  const byUseCase = new Map<string, Fields[]>();
  // A preparation does not choose which use case runs: the act that follows does.
  for (const receiver of receivers.filter((candidate) => candidate.step === undefined)) {
    const useCase = receiver.useCases.join(' + ');
    byUseCase.set(useCase, [...(byUseCase.get(useCase) ?? []), ...receiver.messages.map((message) => message.fields)]);
  }
  if (byUseCase.size < 2) return [];
  const paths = new Set([...byUseCase.values()].flat().flatMap((fields) => [...fields.keys()]));
  return [...paths].filter((path) => {
    const constants = [...byUseCase.values()].map((messages) => constantValue(messages, path));
    return constants.every((value) => value !== undefined) && new Set(constants).size > 1;
  });
}

function constantValue(messages: readonly Fields[], path: string): string | undefined {
  const values = new Set(messages.map((fields) => fields.get(path)?.value));
  return values.size === 1 ? [...values][0] : undefined;
}

function receiverProof(receiver: Received, published: readonly Published[], deciding: readonly string[]): ReceiverProof {
  const base = { title: receiver.title, useCases: receiver.useCases, ...(receiver.step === undefined ? {} : { step: receiver.step }) };
  const [first] = receiver.messages;
  if (first === undefined || published.length === 0) return { ...base, status: 'unjudged', mismatches: [], ...(first === undefined ? {} : { received: first.raw }) };
  const compared = receiver.messages.map((message) => ({ message, ...nearest(message, published, deciding) }));
  const failing = compared.find((comparison) => comparison.mismatches.length > 0);
  const shown = failing ?? compared[0]!;
  return { ...base, status: failing === undefined ? 'credible' : 'hypothetical', mismatches: shown.mismatches, received: shown.message.raw, nearest: shown.to.raw };
}

/** The published message the received one is closest to, its envelope taken off as the receiver's was, and what it differs in. */
function nearest(message: Fed, published: readonly Published[], deciding: readonly string[]): { readonly to: Published; readonly mismatches: Mismatch[] } {
  return published
    .map((candidate) => ({ to: candidate, mismatches: mismatchesOf(message.fields, leavesOf(contentOf(candidate.value, message.envelope)), deciding) }))
    .reduce((best, next) => (next.mismatches.length < best.mismatches.length ? next : best));
}

function mismatchesOf(received: Fields, expected: Fields, deciding: readonly string[]): Mismatch[] {
  const mismatches: Mismatch[] = [];
  for (const [path, want] of expected) {
    const got = received.get(path);
    if (got === undefined) mismatches.push({ kind: 'missing', path });
    else if (got.type !== want.type) mismatches.push({ kind: 'type', path, expected: want.type, received: got.type });
    else if (deciding.includes(path) && got.value !== want.value) mismatches.push({ kind: 'value', path, expected: want.value, received: got.value });
  }
  for (const path of received.keys()) if (!expected.has(path)) mismatches.push({ kind: 'extra', path });
  return mismatches;
}

/** A message a receiver was fed: its content's leaves when the run kept the content, the whole message's otherwise. */
function fedOf(raw: string, content: string | undefined): Fed[] {
  const message = parsed(raw);
  if (!isRecord(message)) return [];
  const given = content === undefined ? undefined : parsed(content);
  const envelope = given === undefined ? undefined : wrappingOf(message, given);
  return envelope === undefined ? [{ raw, fields: leavesOf(message) }] : [{ raw, fields: leavesOf(given), envelope }];
}

/** Where `content` lies in `message`: a field holding it whole, or the root holding its fields beside others. */
function wrappingOf(message: unknown, content: unknown): Envelope | undefined {
  if (!isRecord(message) || !isRecord(content)) return undefined;
  const at = pathTo(message, content, []);
  if (at !== undefined) return at.length === 0 ? { beside: [] } : { at };
  const holds = Object.entries(content).every(([key, value]) => key in message && sameJson(message[key], value));
  return holds ? { beside: Object.keys(message).filter((key) => !(key in content)) } : undefined;
}

function pathTo(value: unknown, content: unknown, path: readonly string[]): string[] | undefined {
  if (sameJson(value, content)) return [...path];
  if (!isRecord(value)) return undefined;
  for (const [key, child] of Object.entries(value)) {
    const found = pathTo(child, content, [...path, key]);
    if (found !== undefined) return found;
  }
  return undefined;
}

/** The emitter's message with the receiver's envelope taken off; whole when it has none, or lacks where it lies. */
function contentOf(message: unknown, envelope: Envelope | undefined): unknown {
  if (envelope === undefined || !isRecord(message)) return message;
  if ('beside' in envelope) return Object.fromEntries(Object.entries(message).filter(([key]) => !envelope.beside.includes(key)));
  const content = envelope.at.reduce<unknown>((value, key) => (isRecord(value) ? value[key] : undefined), message);
  return content === undefined ? message : content;
}

function leavesOf(value: unknown): Fields {
  const fields = new Map<string, { type: string; value: string }>();
  if (isRecord(value)) flatten(value, '', fields);
  return fields;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function sameJson(left: unknown, right: unknown): boolean {
  return JSON.stringify(left) === JSON.stringify(right);
}

function flatten(value: Record<string, unknown>, prefix: string, into: Map<string, { type: string; value: string }>): void {
  for (const [key, field] of Object.entries(value)) {
    const path = prefix === '' ? key : `${prefix}.${key}`;
    if (field !== null && typeof field === 'object' && !Array.isArray(field)) flatten(field as Record<string, unknown>, path, into);
    else into.set(path, { type: field === null ? 'null' : Array.isArray(field) ? 'array' : typeof field, value: JSON.stringify(field) });
  }
}

function typeOf(sample: string): string | undefined {
  const message = parsed(sample);
  return message !== null && typeof message === 'object' && typeof (message as { type?: unknown }).type === 'string' ? (message as { type: string }).type : undefined;
}

function parsed(sample: string): unknown {
  try {
    return JSON.parse(sample);
  } catch {
    return undefined;
  }
}
