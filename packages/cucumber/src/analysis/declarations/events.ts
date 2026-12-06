/**
 * What the source says of the events it declares, without running anything: an event is declared once by its
 * producer, `Events.message({ topic, event, factory, key })`, in a constant or in the `message` entry of an action.
 * A textual, conservative reading: an address not written in plain is never guessed, and `check` names it.
 */

import { balanced, IDENT } from './actions';
import { splitTopLevel } from '../sources/constant-values';
import { blankComments, lineAt, literalField } from '../sources/source-text';

export interface EventDeclaration {
  /** The constant that holds it, or the action whose `message` entry declares it: the link with the steps. */
  readonly name: string;
  /** The event on the wire, the label of the report. */
  readonly id: string;
  readonly topic: string;
  /** The message factory it names, when it names one. */
  readonly factory?: string;
  readonly line: number;
  /** The domain of the folder it is declared in (`domains/<d>/`); absent outside one, as an event has no domain. */
  readonly domain?: string;
  /** Who publishes it: the file or folder under `semantics/events/` that declares it; absent when an action does. */
  readonly producer?: string;
}

/** Where an event is declared: the domain of its folder, the producer of its file. */
export interface EventPlace {
  readonly domain?: string;
  readonly producer?: string;
}

/** An event whose topic or event is not a literal: the report and `check` cannot read its address. */
export interface EventAddressProblem {
  readonly line: number;
  readonly name: string;
}

interface EventCall {
  readonly name: string;
  readonly line: number;
  readonly body: string;
}

export function readEvents(source: string, { domain, producer }: EventPlace = {}): EventDeclaration[] {
  return eventCalls(source).flatMap(({ name, line, body }) => {
    const id = literalField(body, 'event');
    const topic = literalField(body, 'topic');
    if (id === undefined || topic === undefined) return [];
    const factory = literalField(body, 'factory');
    return [
      {
        name,
        id,
        topic,
        ...(factory === undefined ? {} : { factory }),
        line,
        ...(domain === undefined ? {} : { domain }),
        ...(producer === undefined ? {} : { producer }),
      },
    ];
  });
}

/** The producer `semantics/events/<producer>.ts` (or `<producer>/…`) names; none elsewhere. */
export function producerOfPath(filePath: string): string | undefined {
  const parts = filePath.split(/[\\/]/);
  const at = parts.findIndex((part, index) => part === 'semantics' && parts[index + 1] === 'events');
  const named = at >= 0 ? parts[at + 2] : undefined;
  return named === undefined ? undefined : named.replace(/\.[cm]?[jt]s$/u, '');
}

export function eventAddressProblems(source: string): EventAddressProblem[] {
  return eventCalls(source)
    .filter(({ body }) => literalField(body, 'event') === undefined || literalField(body, 'topic') === undefined)
    .map(({ name, line }) => ({ line, name }));
}

/** The names of the message factories the channels declare (`messageFactories: { name: … }`). */
export function readMessageFactories(source: string): string[] {
  return readMessageFactoriesByChannel(source).flat();
}

/** The factories of each channel, one list per `messageFactories: { name: … }` the source writes. */
export function readMessageFactoriesByChannel(source: string): string[][] {
  const content = blankComments(source);
  const channels: string[][] = [];
  for (const field of content.matchAll(WRITTEN_FACTORIES)) {
    const inside = balanced(content, (field.index ?? 0) + field[0].length - 1);
    if (inside !== undefined) channels.push(topLevelKeys(inside));
  }
  return channels;
}

/** Whether the source gives a channel factories it does not write there: a constant, a shorthand, an import. */
export function givesUnreadMessageFactories(source: string): boolean {
  const content = blankComments(source);
  return [...content.matchAll(/\bmessageFactories\b/gu)].length > [...content.matchAll(WRITTEN_FACTORIES)].length;
}

const WRITTEN_FACTORIES = /\bmessageFactories\s*:\s*\{/gu;

export interface MessageFactoryDeclaration {
  readonly name: string;
  /** `carrier: toCarrier`, as the channel writes it. */
  readonly written: string;
  readonly line: number;
  /** The function it names, when the file declares it: several factories may share one. */
  readonly code?: string;
}

/** The message factories the channels declare, each with its code: what turns a scenario's payload into the message sent. */
export function readMessageFactoryDeclarations(source: string): MessageFactoryDeclaration[] {
  const content = blankComments(source);
  const declarations: MessageFactoryDeclaration[] = [];
  for (const field of content.matchAll(/\bmessageFactories\s*:\s*\{/gu)) {
    const opening = (field.index ?? 0) + field[0].length - 1;
    const inside = balanced(content, opening);
    if (inside === undefined) continue;
    let cursor = 0;
    for (const entry of splitTopLevel(inside)) {
      const relative = inside.indexOf(entry, cursor);
      cursor = relative + entry.length;
      const at = opening + 1 + relative;
      const written = new RegExp(String.raw`^(['"]?)(${IDENT})\1\s*:\s*([\s\S]+)$`, 'u').exec(entry);
      if (written?.[2] === undefined || written[3] === undefined) continue;
      const value = source.slice(at, at + entry.length).replace(/^[^:]*:\s*/u, '').trim();
      const named = new RegExp(String.raw`^${IDENT}$`, 'u').test(value) ? functionDeclared(source, content, value) : undefined;
      declarations.push({ name: written[2], written: source.slice(at, at + entry.length).trim(), line: lineAt(content, at), ...(named === undefined ? {} : { code: named }) });
    }
  }
  return declarations;
}

/** `const toCarrier = …;` or `function toCarrier(…) { … }`, as the file writes it. */
function functionDeclared(source: string, content: string, name: string): string | undefined {
  const start = new RegExp(String.raw`\b(?:const|let|function)\s+${name}\b`, 'u').exec(content);
  if (start === null) return undefined;
  let depth = 0;
  for (let index = start.index; index < content.length; index += 1) {
    const char = content[index] ?? '';
    if ('([{'.includes(char)) depth += 1;
    else if (')]}'.includes(char)) {
      depth -= 1;
      if (depth === 0 && char === '}' && start[0].startsWith('function')) return source.slice(start.index, index + 1);
    } else if (char === ';' && depth === 0) return source.slice(start.index, index + 1);
  }
  return undefined;
}

/** The event a step delivers without naming a handler: `incoming.deliver(orderConfirmed, …)`. */
export function eventSentIn(body: string): string | undefined {
  return new RegExp(String.raw`\.deliver\s*\(\s*(${IDENT})`, 'u').exec(body)?.[1];
}

// A constant `const x = Events.message(…)`, or a use case's entry `const a = UseCases.create({ … message: Events.message(…) })`.
function eventCalls(source: string): EventCall[] {
  const content = blankComments(source);
  const calls: EventCall[] = [];
  for (const call of content.matchAll(/Events\.message\s*/gu)) {
    const at = call.index ?? 0;
    const opening = objectArgumentOf(content, at + call[0].length);
    const body = opening === undefined ? undefined : balanced(content, opening);
    const name = declaringName(content, at);
    if (body === undefined || name === undefined) continue;
    calls.push({ name, line: content.slice(0, at).split('\n').length, body });
  }
  return calls;
}

function declaringName(content: string, at: number): string | undefined {
  const before = content.slice(0, at);
  const constant = new RegExp(String.raw`(?:const|let|var)\s+(${IDENT})\s*=\s*$`, 'u').exec(before);
  if (constant !== null) return constant[1];
  if (!/\bmessage\s*:\s*$/u.test(before)) return undefined;
  const actions = [...before.matchAll(new RegExp(String.raw`(?:const|let|var)\s+(${IDENT})\s*=\s*UseCases\.create\s*\(`, 'gu'))];
  return actions.at(-1)?.[1];
}

function topLevelKeys(inside: string): string[] {
  const keys: string[] = [];
  let depth = 0;
  let expectingKey = true;
  for (let index = 0; index < inside.length; index += 1) {
    const char = inside[index]!;
    if (char === "'" || char === '"' || char === '`') {
      const end = inside.indexOf(char, index + 1);
      if (depth === 0 && expectingKey) {
        keys.push(inside.slice(index + 1, end));
        expectingKey = false;
      }
      index = end;
    } else if ('([{'.includes(char)) depth += 1;
    else if (')]}'.includes(char)) depth -= 1;
    else if (char === ',' && depth === 0) expectingKey = true;
    else if (depth === 0 && expectingKey && /[\p{L}_$]/u.test(char)) {
      const key = new RegExp(String.raw`^${IDENT}`, 'u').exec(inside.slice(index))![0];
      keys.push(key);
      index += key.length - 1;
      expectingKey = false;
    }
  }
  return keys;
}

// The typed form `Events.message<Payload, Message>({ … })` is the one the API invites: its type
// arguments are skipped, whatever they nest, before the object the call takes.
function objectArgumentOf(content: string, from: number): number | undefined {
  let index = from;
  if (content[index] === '<') {
    let depth = 0;
    for (; index < content.length; index += 1) {
      if (content[index] === '<') depth += 1;
      if (content[index] === '>' && content[index - 1] !== '=') depth -= 1;
      if (depth === 0) break;
    }
    index += 1;
  }
  const call = /^\s*\(\s*\{/u.exec(content.slice(index));
  return call === null ? undefined : index + call[0].length - 1;
}
