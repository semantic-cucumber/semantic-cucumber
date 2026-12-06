import { CucumberExpression, ParameterType, ParameterTypeRegistry } from '@cucumber/cucumber-expressions';
import { escapeRegExp } from '../../support/escape-regexp';

/** What a placeholder holds: a named type, or a finite choice written in place (`{order:(mine|another)}`). */
export type SlotType =
  | { readonly kind: 'named'; readonly name: string }
  | { readonly kind: 'choice'; readonly options: readonly string[] };

/** A placeholder of a phrase: the key of the callback's object, and what it holds. */
export interface Slot {
  readonly name: string;
  readonly type: SlotType;
  /** As written in the phrase, `{warehouseId}` or `{who:actor}`: what an error quotes. */
  readonly written: string;
}

export interface ParsedPhrase {
  readonly source: string;
  readonly slots: readonly Slot[];
  /** The phrase as a Cucumber expression, each placeholder replaced by `{slotN}`. */
  readonly template: string;
}

export class PhraseError extends Error {}

/** The keys the callback's object reserves for the step's attachment: no placeholder may take them. */
const RESERVED_SLOT_NAMES: ReadonlySet<string> = new Set(['table', 'docString']);

const IDENTIFIER = /^[A-Za-z_$][A-Za-z0-9_$]*$/;

/**
 * Reads the placeholders of a phrase, and refuses what the grammar forbids before anything compiles:
 * `{}`, a name used twice, a malformed placeholder. The rest of the phrase stays a Cucumber
 * expression — optional text, alternatives, escapes — and is checked by Cucumber's own parser.
 */
export function parsePhrase(source: string): ParsedPhrase {
  const slots: Slot[] = [];
  let template = '';

  for (let index = 0; index < source.length; index += 1) {
    const character = source[index];
    if (character === '\\') {
      template += source.slice(index, index + 2);
      index += 1;
      continue;
    }
    if (character !== '{') {
      template += character;
      continue;
    }

    const end = source.indexOf('}', index);
    if (end === -1) throw new PhraseError(`"${source}": the placeholder at column ${index + 1} is not closed by "}".`);
    const slot = readSlot(source, source.slice(index, end + 1));
    if (slots.some((known) => known.name === slot.name)) throw duplicateName(source, slot.name);
    template += `{slot${slots.length}}`;
    slots.push(slot);
    index = end;
  }

  refuseInvalidExpression(source, template, slots.length);
  return { source, slots, template };
}

function readSlot(source: string, written: string): Slot {
  const inside = written.slice(1, -1).trim();
  if (inside === '') {
    throw new PhraseError(
      `"${source}": {} captures without a name. Name what it holds and its type: {reference:word}, {label:text}.`,
    );
  }

  const colon = inside.indexOf(':');
  const name = (colon === -1 ? inside : inside.slice(0, colon)).trim();
  if (!IDENTIFIER.test(name)) {
    throw new PhraseError(
      `"${source}": ${written} — "${name}" is not a valid name. It becomes a key of the callback's object: ` +
        'letters, digits and _, not starting with a digit. A type with spaces is written after the name: {buyer:guest customer}.',
    );
  }
  if (RESERVED_SLOT_NAMES.has(name)) {
    throw new PhraseError(`"${source}": ${written} — "${name}" is reserved for the step's DataTable or DocString. Choose another name.`);
  }

  if (colon === -1) return { name, type: { kind: 'named', name }, written };
  return { name, type: readType(source, written, inside.slice(colon + 1).trim()), written };
}

function readType(source: string, written: string, type: string): SlotType {
  if (type.startsWith('(')) {
    if (!type.endsWith(')')) throw new PhraseError(`"${source}": ${written} — a choice is written between parentheses: {order:(mine|another)}.`);
    const options = type.slice(1, -1).split('|').map((option) => option.trim());
    if (options.some((option) => option === '')) throw new PhraseError(`"${source}": ${written} — a choice has an empty option.`);
    return { kind: 'choice', options };
  }
  if (type === '' || /[{}()|:]/.test(type)) throw new PhraseError(`"${source}": ${written} — no type after ":". Write {name:type}.`);
  return { kind: 'named', name: type };
}

function duplicateName(source: string, name: string): PhraseError {
  return new PhraseError(
    `"${source}": two placeholders are named "${name}", and each becomes a key of the callback's object. ` +
      `Give each its own name, with its type: {done:int} of {total:int}.`,
  );
}

function refuseInvalidExpression(source: string, template: string, slotCount: number): void {
  try {
    expressionOf(template, Array.from({ length: slotCount }, () => '.*'));
  } catch (error) {
    throw new PhraseError(`"${source}": ${(error as Error).message}`);
  }
}

/** The regular expressions a type recognises, or undefined when no type has that name. */
export type SlotPatterns = (typeName: string) => readonly string[] | undefined;

/** The placeholders whose type no one declares. */
export function unknownSlots(phrase: ParsedPhrase, patternsOf: SlotPatterns): Slot[] {
  return phrase.slots.filter((slot) => slot.type.kind === 'named' && patternsOf(slot.type.name) === undefined);
}

/**
 * The regular expression handed to Cucumber.
 *
 * Each placeholder becomes one group `((?:…))` with no group inside: Cucumber looks every
 * top-level group of a regex step up by its exact source, and would hand to a suite's type one
 * whose source it declares. No type is declared as `(?:…)`, and a single group
 * gives Cucumber a single value, the raw text the library resolves itself.
 */
export function compilePhrase(phrase: ParsedPhrase, patternsOf: SlotPatterns): RegExp {
  const unknown = unknownSlots(phrase, patternsOf);
  if (unknown.length > 0) throw new PhraseError(`"${phrase.source}": no type named ${unknown.map((slot) => `"${typeNameOf(slot)}"`).join(', ')}.`);

  return expressionOf(phrase.template, phrase.slots.map((slot) => slotPattern(slot, patternsOf))).regexp;
}

function typeNameOf(slot: Slot): string {
  return slot.type.kind === 'named' ? slot.type.name : 'choice';
}

function slotPattern(slot: Slot, patternsOf: SlotPatterns): string {
  const alternatives = slot.type.kind === 'choice' ? slot.type.options.map(escapeRegExp) : (patternsOf(slot.type.name) ?? []).map(withoutCaptureGroups);
  return alternatives.map((alternative) => `(?:${alternative})`).join('|');
}

function expressionOf(template: string, patterns: readonly string[]): CucumberExpression {
  const registry = new ParameterTypeRegistry();
  patterns.forEach((pattern, index) => {
    registry.defineParameterType(new ParameterType(`slot${index}`, pattern, null, (value: string) => value, false, false));
  });
  return new CucumberExpression(template, registry);
}

/** Turns every capturing group of a regular expression's source into a non-capturing one. */
export function withoutCaptureGroups(source: string): string {
  let result = '';
  let inClass = false;
  for (let index = 0; index < source.length; index += 1) {
    const character = source[index];
    if (character === '\\') {
      result += source.slice(index, index + 2);
      index += 1;
      continue;
    }
    if (inClass) {
      if (character === ']') inClass = false;
      result += character;
      continue;
    }
    if (character === '[') {
      inClass = true;
      result += character;
      continue;
    }
    if (character === '(' && source[index + 1] !== '?') {
      result += '(?:';
      continue;
    }
    const named = /^\(\?<([A-Za-z_][A-Za-z0-9_]*)>/.exec(source.slice(index));
    if (named !== null) {
      result += '(?:';
      index += named[0].length - 1;
      continue;
    }
    result += character;
  }
  return result;
}
