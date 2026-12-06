import { phraseSlots } from '../../../analysis/phrases/matcher';
import type { StepMatchFound } from './editor-project';

/** An actor a step names: by its type's word, or by a name its scenario introduced. */
export interface StepActor {
  /** The word in the step: `customer`, `Alice`. */
  readonly word: string;
  readonly typeName: string;
  readonly kind: 'type' | 'named';
  readonly start: number;
  readonly end: number;
}

/** The actors a step names, in its order: the types it mentions and the names introduced before it, the longest first. */
export function actorsNamedInStep(stepText: string, actorTypes: readonly string[], introduced: ReadonlyMap<string, string>): StepActor[] {
  const actors: StepActor[] = [];
  const free = (start: number, end: number) => !actors.some((actor) => start < actor.end && actor.start < end);
  for (const typeName of [...actorTypes].sort((left, right) => right.length - left.length)) {
    for (const { start, end } of wordsIn(stepText, typeName)) if (free(start, end)) actors.push({ word: typeName, typeName, kind: 'type', start, end });
  }
  for (const [name, typeName] of [...introduced].sort(([left], [right]) => right.length - left.length)) {
    for (const { start, end } of wordsIn(stepText, name)) if (free(start, end)) actors.push({ word: name, typeName, kind: 'named', start, end });
  }
  return actors.sort((left, right) => left.start - right.start);
}

// The first person, in English or in French, starts with a capital as a name does: it says who speaks, never whom a
// Given presented.
const FIRST_PERSON = new Set(['I', 'Je', 'J']);

/** A capitalised word that is neither a type nor a name introduced: a name no step presented. */
export function unpresentedName(stepText: string, actorTypes: readonly string[], introduced: ReadonlyMap<string, string>): string | undefined {
  const known = new Set([...actorTypes.map((type) => type.toLowerCase()), ...introduced.keys()]);
  return [...stepText.matchAll(/\b[A-Z][A-Za-z0-9_-]*\b/g)]
    .map((match) => match[0])
    .find((word) => !FIRST_PERSON.has(word) && !known.has(word) && !known.has(word.toLowerCase()));
}

/** A step that says « I » or « je »: it names no actor, whoever speaks. */
export function speaksInFirstPerson(stepText: string): boolean {
  return /^(?:I\b|je\b|j['’])/i.test(stepText.trim());
}

function wordsIn(text: string, word: string): { start: number; end: number }[] {
  if (word === '') return [];
  return [...text.matchAll(new RegExp(String.raw`\b${word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\b`, 'g'))].map((match) => ({ start: match.index, end: match.index + word.length }));
}

/**
 * The value of the actor slot that plays a When: the slot named before `.performs(`, else its first actor slot. A body
 * that renames the actor it receives, `({ actor: shopper }) => shopper.performs(…)`, names no slot: the first one plays.
 */
export function actorWhoPlays(match: StepMatchFound, isActorType: (typeName: string | undefined) => boolean): string | undefined {
  const { pattern, performer } = match.declaration;
  if (typeof pattern !== 'string') return undefined;
  const slots = phraseSlots(pattern);
  const named = performer === undefined ? -1 : slots.findIndex((slot) => slot.name === performer);
  const playing = named !== -1 ? named : slots.findIndex((slot) => isActorType(slot.typeName));
  return playing === -1 ? undefined : match.values[playing];
}
