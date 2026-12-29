import { expectedRuleHeldBy, isExpectedRule } from '../core/expected-rule';
import { wireMockExpressionOf } from './wiremock-expression';

/**
 * Values a request body must carry together. An array is matched whole, in any order, a `ValueIs.oneOf` by one of its
 * values, a regular expression by part of a text.
 */
export type BodyMotif = Readonly<Record<string, unknown>>;

/**
 * At least one object of the body, at any depth, carries every value of the motif. The one rule of `matches`, for the
 * stub WireMock serves and for the request the library checks: two rules let a stub answer a call its assertion then
 * refuses.
 */
export function bodyMatches(body: unknown, motif: BodyMotif): boolean {
  return objectsOf(body).some((object) => carriesAll(object, motif));
}

/**
 * The same rule as a WireMock JSONPath: one filter for the whole motif, so that its values are carried by the same
 * object — one filter per key accepted them spread over two.
 */
export function matchesJsonPath(motif: BodyMotif): string {
  return `$..[?(${Object.entries(motif).map(([key, value]) => jsonPathCondition(`@[${JSON.stringify(key)}]`, value)).join(' && ')})]`;
}

/**
 * Sent to WireMock and shown in a message, an expression and a rule keep their writing, apart from a text written
 * alike: as JSON they are objects of no meaning.
 */
export function writtenFilter(filter: unknown): string {
  return (
    JSON.stringify(filter, (_key, value: unknown) => {
      if (value instanceof RegExp) return `RegExp(${String(value)})`;
      return isExpectedRule(value) ? expectedRuleHeldBy(value)!.written : value;
    }) ?? ''
  );
}

/** Only ValueIs.oneOf says its values to a mock: the one rule a mock can hold, as an equality to one of them. */
export function alternativesOf(value: unknown): readonly unknown[] | undefined {
  return isExpectedRule(value) ? expectedRuleHeldBy(value)!.mockAlternatives : undefined;
}

export function expressionsHeldBy(value: unknown): RegExp[] {
  if (value instanceof RegExp) return [value];
  if (typeof value !== 'object' || value === null) return [];
  return Object.values(value).flatMap(expressionsHeldBy);
}

/** Two values of an array of the filter that WireMock would read as one: the array would no longer be matched whole. */
export function readAlike(first: unknown, second: unknown): boolean {
  return elementMatches(first, second) || elementMatches(second, first);
}

function jsonPathCondition(field: string, value: unknown): string {
  const alternatives = alternativesOf(value);
  if (alternatives !== undefined) return `(${alternatives.map((one) => `${field} == ${JSON.stringify(one)}`).join(' || ')})`;
  if (Array.isArray(value)) return [`${field} size ${value.length}`, ...value.map((one) => `${field} contains ${JSON.stringify(one)}`)].join(' && ');
  if (!(value instanceof RegExp)) return `${field} == ${JSON.stringify(value)}`;
  const written = wireMockExpressionOf(value);
  if ('refusal' in written) throw new Error(`${String(value)} cannot be sent to WireMock, as ${written.refusal}.`);
  return `${field} =~ ${written.literal}`;
}

function objectsOf(value: unknown): Record<string, unknown>[] {
  if (Array.isArray(value)) return value.flatMap(objectsOf);
  if (typeof value !== 'object' || value === null) return [];
  const object = value as Record<string, unknown>;
  return [object, ...Object.values(object).flatMap(objectsOf)];
}

function carriesAll(object: Record<string, unknown>, motif: BodyMotif): boolean {
  return Object.entries(motif).every(([key, value]) => carries(object[key], value));
}

function carries(carried: unknown, expected: unknown): boolean {
  const alternatives = alternativesOf(expected);
  if (alternatives !== undefined) return alternatives.some((one) => equalsAsWireMock(carried, one));
  if (Array.isArray(expected)) return carriesWholeArray(carried, expected);
  if (expected instanceof RegExp) return new RegExp(expected.source, expected.flags.replace(/[gy]/g, '')).test(textWireMockReads(carried));
  return equalsAsWireMock(carried, expected);
}

// WireMock reads the size of a text as its length and its content as its parts: "ab" passes for ["a", "b"], "aab" for
// ["a", "ab", "b"].
function carriesWholeArray(carried: unknown, expected: readonly unknown[]): boolean {
  if (typeof carried === 'string') return carried.length === expected.length && expected.every((one) => typeof one === 'string' && carried.includes(one));
  if (!Array.isArray(carried) || carried.length !== expected.length) return false;
  return expected.every((one) => carried.some((element) => elementMatches(element, one)));
}

// The equality of WireMock's JSONPath (`==`) reads a text it expects as a number when the body carries a number, so
// that 1 passes for "1.0" or "+1", while a text carried equals a number only written as JavaScript writes it. A stub
// cannot be made stricter, its filters knowing no type: the check follows it.
function equalsAsWireMock(carried: unknown, expected: unknown): boolean {
  if (carried === expected) return true;
  if (typeof carried === 'number' && typeof expected === 'string') return isDecimalText(expected) && Number(expected) === carried;
  if (typeof carried === 'string' && typeof expected === 'number') return carried === String(expected);
  return false;
}

// `contains` compares the other way round: a number expected reads a text carried as a number.
function elementMatches(element: unknown, expected: unknown): boolean {
  if (element === expected) return true;
  if (typeof element === 'string' && typeof expected === 'number') return isDecimalText(element) && Number(element) === expected;
  if (typeof element === 'number' && typeof expected === 'string') return String(element) === expected;
  return false;
}

// Java's decimal number: "01", "1.", ".5", "+1", "1e0", never " 1" nor "0x1".
function isDecimalText(text: string): boolean {
  return /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(text);
}

// WireMock matches an expression against the text of a number, a boolean or an array, and against an empty text in
// place of null, of an object or of an absent field: an expression that accepts it then matches them.
function textWireMockReads(value: unknown): string {
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') return String(value);
  return Array.isArray(value) ? JSON.stringify(value) : '';
}
