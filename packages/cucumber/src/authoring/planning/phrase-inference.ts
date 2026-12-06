import { escapeRegExp } from '../../support/escape-regexp';

export interface InferredSlot {
  readonly name: string;
  /** `string`, `int`, `float`, `actor`, and — once the author says which value they are — `resource`, `scope`. */
  readonly type: string;
  /** What the step wrote there, quotes off. */
  readonly value: string;
}

export interface InferredPhrase {
  /** Literal text and `{index}` markers where the slots go, in order. */
  readonly parts: readonly (string | number)[];
  readonly slots: readonly InferredSlot[];
}

// A single quote touching a letter or a digit on its outer side is an apostrophe of the step's own words (l'article, customer's),
// never the quote of a value: two of them in a step would otherwise swallow all that stands between.
const VALUE = /"((?:[^"\\]|\\.)*)"|(?<![\p{L}\p{M}\p{N}])'((?:[^'\\]|\\.)*)'(?![\p{L}\p{M}\p{N}])|\b(\d+(?:\.\d+)?)\b/gu;

/**
 * The phrase a definition would take for a step as written, the way Cucumber's snippets read a step but with the
 * library's slots: a quoted text a `{value:string}`, a number a `{value2:int}`, the first actor type a slot named after it, `{customer}`. A value
 * is named neutrally: a word nearby does not say what it means, and a wrong name reads as a right one.
 */
export function inferPhrase(stepText: string, actorTypes: readonly string[], actorAt?: ActorMention): InferredPhrase {
  return phraseWith(stepText, (values) => actorAt ?? firstOutsideValues(actorTypeMentions(stepText, actorTypes), values));
}

export function inferPhraseAmong(stepText: string, mentions: readonly ActorMention[]): InferredPhrase {
  return phraseWith(stepText, (values) => firstOutsideValues(mentions, values));
}

export interface ActorMention {
  readonly start: number;
  readonly end: number;
  readonly typeName: string;
}

type Span = { readonly start: number; readonly end: number };

const firstOutsideValues = (mentions: readonly ActorMention[], values: readonly Span[]) =>
  mentions.find((mention) => !values.some((value) => mention.start < value.end && value.start < mention.end));

function phraseWith(stepText: string, actorOf: (values: readonly Span[]) => ActorMention | undefined): InferredPhrase {
  const found: { start: number; end: number; slot: Omit<InferredSlot, 'name'> & { hint?: string } }[] = [];
  for (const match of stepText.matchAll(VALUE)) {
    const start = match.index ?? 0;
    const quoted = match[1] ?? match[2];
    found.push({ start, end: start + match[0].length, slot: quoted === undefined ? numberSlot(match[3] ?? '') : { type: 'string', value: quoted } });
  }
  const actor = actorOf(found);
  if (actor !== undefined) found.push({ start: actor.start, end: actor.end, slot: { type: 'actor', value: actor.typeName } });
  found.sort((left, right) => left.start - right.start);

  const names = new Set<string>();
  const parts: (string | number)[] = [];
  const slots: InferredSlot[] = [];
  let cursor = 0;
  for (const { start, end, slot } of found) {
    parts.push(stepText.slice(cursor, start));
    const name = slot.type === 'actor' ? actorSlotName(slot.value) : uniqueName('value', names);
    names.add(name);
    parts.push(slots.length);
    slots.push({ name, type: slot.type, value: slot.value });
    cursor = end;
  }
  parts.push(stepText.slice(cursor));
  return { parts: parts.filter((part) => part !== ''), slots };
}

function numberSlot(value: string): Omit<InferredSlot, 'name'> {
  return { type: value.includes('.') ? 'float' : 'int', value };
}

/** The actor types a step names, in the order it names them: who may be the one acting. */
export function actorTypesNamedIn(stepText: string, actorTypes: readonly string[]): string[] {
  const named = actorTypeMentions(stepText, actorTypes).map((mention) => mention.typeName);
  return [...new Set(named)];
}

/** The Cucumber expression of an inferred phrase, its literal text escaped where an expression would read syntax. */
export function phrasePattern(phrase: InferredPhrase): string {
  return phrase.parts
    .map((part) => {
      if (typeof part === 'string') return part.replace(/[(){}/\\]/g, '\\$&');
      const slot = phrase.slots[part]!;
      return slot.type === 'actor' ? `{${slot.name}}` : `{${slot.name}:${slot.type}}`;
    })
    .join('');
}

/** The same phrase with some of its slots retyped: the author says which value is the resource, which the scope. */
export function retype(phrase: InferredPhrase, types: Readonly<Record<number, string>>): InferredPhrase {
  return { ...phrase, slots: phrase.slots.map((slot, index) => (types[index] === undefined ? slot : { ...slot, type: types[index]! })) };
}

const ANY_ACTOR = 'actor';

// A type of one word names its slot, `{customer}` giving a Customer the callback reads; `support agent` cannot name one.
function actorSlotName(typeName: string): string {
  return /^[a-z][A-Za-z0-9]*$/.test(typeName) ? typeName : ANY_ACTOR;
}

/** The same phrase with its actor slot `{actor}`, whatever type the step names: any actor may then play the step, one the application refuses included. */
export function openToAnyActor(phrase: InferredPhrase): InferredPhrase {
  return { ...phrase, slots: phrase.slots.map((slot) => (slot.type === 'actor' ? { ...slot, name: ANY_ACTOR } : slot)) };
}

function uniqueName(name: string, taken: ReadonlySet<string>): string {
  if (!taken.has(name)) return name;
  let index = 2;
  while (taken.has(`${name}${index}`)) index += 1;
  return `${name}${index}`;
}

/** Every declared actor type a step's text mentions, in order; the longest first, so `guest customer` is not also read as `customer`. */
function actorTypeMentions(text: string, actorTypes: readonly string[]): ActorMention[] {
  const mentions: ActorMention[] = [];
  for (const typeName of [...actorTypes].sort((left, right) => right.length - left.length)) {
    if (typeName === '') continue;
    for (const match of text.matchAll(new RegExp(`\\b${escapeRegExp(typeName)}\\b`, 'g'))) {
      const start = match.index ?? 0;
      const end = start + typeName.length;
      if (!mentions.some((mention) => start < mention.end && mention.start < end)) mentions.push({ typeName, start, end });
    }
  }
  return mentions.sort((left, right) => left.start - right.start);
}

