import { isDeepStrictEqual } from 'node:util';
import { isPlainObject } from '@semantic-cucumber/system/internal';
import { isValueConstraint } from '../../vocabulary/expected-values/value-is';
import { isInstantExpectation } from '../../vocabulary/time/instant';
import { instantExpectationMet } from '../../vocabulary/time/instant-match';
import { scenarioTimeline } from '../../vocabulary/time/scenario-timeline';
import { pairOneToOne } from './one-to-one-pairing';

/**
 * Expected objects match as subsets at every depth (like `toMatchObject`), not only at the top level, which would be an
 * arbitrary cutoff. An expected array lists every element, in any order, each element itself a subset: no
 * case was found that needs the order, and an object inside an array is as partial as anywhere else. Scalars match by
 * strict equality, a text matches an expression expected in its place, a date an instant the scenario named, and any
 * value a constraint of `ValueIs`. Under a field, {} is no subset: it is an empty object.
 */
export function matchesDeep(actual: unknown, expected: unknown): boolean {
  if (Array.isArray(expected)) return pairsEveryElement(actual, expected, matchesDeep);
  if (isValueConstraint(expected)) return expected.isMetBy(actual, scenarioTimeline.reference());
  if (isInstantExpectation(expected)) return instantMet(actual, expected);
  if (expected instanceof RegExp && typeof actual === 'string') return matchedBy(actual, expected);
  if (!isPartialRecord(expected)) return sameValue(actual, expected);
  if (!isKeyed(actual)) return false;
  return Object.entries(expected).every(([key, value]) => matchesUnderAField(actual[key], value));
}

export function isFieldless(expected: unknown): boolean {
  return isPartialRecord(expected) && Object.keys(expected).length === 0;
}

// Read as a subset, {} under a field would accept any object, where its author means an empty one.
export function matchesUnderAField(actual: unknown, expected: unknown): boolean {
  if (Array.isArray(expected)) return pairsEveryElement(actual, expected, matchesUnderAField);
  return isFieldless(expected) ? isPartialRecord(actual) && equalsDeep(actual, expected) : matchesDeep(actual, expected);
}

// A global or sticky expression reads on from where its last match ended, and one expected value is compared many
// times: with each element, then again to tell which field differs.
function matchedBy(text: string, expression: RegExp): boolean {
  if (!expression.global && !expression.sticky) return expression.test(text);
  const readingFrom = expression.lastIndex;
  expression.lastIndex = 0;
  try {
    return expression.test(text);
  } finally {
    expression.lastIndex = readingFrom;
  }
}

/** Equal values, two dates being equal by their moment: an instant a system hands back is a date of a class of its own. */
export function sameValue(actual: unknown, expected: unknown): boolean {
  if (actual instanceof Date && expected instanceof Date) return actual.getTime() === expected.getTime() || (Number.isNaN(actual.getTime()) && Number.isNaN(expected.getTime()));
  return isDeepStrictEqual(actual, expected);
}

// Read when compared, not when written: a Then's `now` is met by what the When wrote, and the When has run by then.
function instantMet(actual: unknown, expected: Parameters<typeof instantExpectationMet>[0]): boolean {
  return instantExpectationMet(expected, actual, scenarioTimeline.reference());
}

/** The first field of an expected value that holds what `isRule` tells, a rule which a comparison of whole values cannot read. */
export function fieldHolding(expected: unknown, isRule: (value: unknown) => boolean, field = ''): string | undefined {
  if (isRule(expected)) return field;
  if (Array.isArray(expected)) return firstFound(expected.map((element: unknown, index) => fieldHolding(element, isRule, `${field}[${index}]`)));
  if (!isPartialRecord(expected)) return undefined;
  return firstFound(Object.entries(expected).map(([key, value]) => fieldHolding(value, isRule, field === '' ? key : `${field}.${key}`)));
}

function firstFound(fields: readonly (string | undefined)[]): string | undefined {
  return fields.find((field) => field !== undefined);
}

/**
 * The same comparison with no field left out: a record carries the expected fields and no other, at every depth. A
 * field expected `undefined` is an absent one, as it is for `matchesDeep`.
 */
export function equalsDeep(actual: unknown, expected: unknown): boolean {
  if (Array.isArray(expected)) return pairsEveryElement(actual, expected, equalsDeep);
  if (isInstantExpectation(expected)) return instantMet(actual, expected);
  if (!isPartialRecord(expected)) return sameValue(actual, expected);
  if (!isKeyed(actual)) return false;
  return fieldsOfEither(actual, expected).every((key) => equalsDeep(actual[key], expected[key]));
}

export function fieldsOfEither(first: Readonly<Record<string, unknown>>, second: Readonly<Record<string, unknown>>): string[] {
  return [...new Set([...Object.keys(first), ...Object.keys(second)])];
}

/** A value read key by key on the observed side: an object, not an array nor a scalar. */
export function isKeyed(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Only a plain object is partial, compared field by field. A Date, a Buffer or a RegExp has no field to walk: read as
 * an object, it would match any object, whatever its instant or its bytes.
 */
export function isPartialRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return isPlainObject(value);
}

function pairsEveryElement(actual: unknown, expected: readonly unknown[], compares: (actual: unknown, expected: unknown) => boolean): boolean {
  if (!Array.isArray(actual) || actual.length !== expected.length) return false;
  const pairing = pairOneToOne(expected.length, actual.length, (wanted, element) => compares(actual[element], expected[wanted]));
  return pairing.unpairedExpected.length === 0;
}
