import { isMaskedField, REDACTED, withoutSecrets } from '@semantic-cucumber/system/internal';
import { isValueConstraint } from '../../vocabulary/expected-values/value-is';
import { isInstantExpectation } from '../../vocabulary/time/instant';
import { closestElement, differingKeys, formatField, formatValue, matchingKeyCount } from '../front/closest-element';
import { closestTo, dateWithoutZoneOf, expectedListOf, expectedValue, hashesHint, type ExpectedElement } from '../front/expected-element';
import { isPartialRecord, matchesDeep } from './deep-subset';
import { pairOneToOne } from './one-to-one-pairing';

const SHOWN_ELEMENTS = 5;

/** Throws unless every expected element has its own observed element and no observed one is left over. Returns the observed ones. */
export function assertExactly(observed: readonly unknown[], expected: readonly ExpectedElement[]): readonly unknown[] {
  const { missing, unexpected } = pairElements(observed, expected);
  if (missing.length === 0 && unexpected.length === 0) return observed;
  throw new Error(
    joinParts([
      `Expected exactly ${expected.length} element(s), observed ${observed.length}`,
      missing.length > 0 ? `missing: ${formatList(missing.map((element) => element.shown()))}` : '',
      unexpected.length > 0 ? `unexpected: ${formatList(unexpected.map(formatValue))}` : '',
      ...closestDifferences(missing, unexpected),
      hashesHint(missing, observed) ?? '',
      dateWithoutZoneOf(missing, observed) ?? '',
    ]),
  );
}

/** Throws unless every expected element has its own observed element; extra observed elements are allowed. Returns the paired ones. */
export function assertEachFound(observed: readonly unknown[], expected: readonly ExpectedElement[]): readonly unknown[] {
  const { missing, paired } = pairElements(observed, expected);
  if (missing.length === 0) return paired;
  if (observed.length === 0) {
    throw new Error(`Expected ${formatList(missing.map((element) => element.shown()))}, but no element was observed.`);
  }
  throw new Error(
    joinParts([
      `Expected each of ${expected.length} element(s) to have an observed element of its own, among ${observed.length} observed`,
      `missing: ${formatList(missing.map((element) => element.shown()))}`,
      ...missing.flatMap((element) => alreadyTaken(element, observed)),
      ...closestDifferences(missing.filter((element) => !observed.some((candidate) => element.matches(candidate))), observed),
      hashesHint(missing, observed) ?? '',
      dateWithoutZoneOf(missing, observed) ?? '',
    ]),
  );
}

/** What a collection was selected among, by which values: a count that is wrong then names what was left out. */
export interface Selection {
  readonly among: readonly unknown[];
  readonly criteria: readonly unknown[];
}

/** One expected element is carried by an observed one, and each element of an expected list has an observed one of its own. */
export function assertContains(observed: readonly unknown[], expected: unknown): readonly unknown[] {
  const list = expectedListOf(expected);
  return list === undefined ? assertCarried(observed, expected) : assertEachFound(observed, list);
}

export function assertCarried(observed: readonly unknown[], expected: unknown): readonly unknown[] {
  const carrying = observed.filter((element) => matchesDeep(element, expected));
  if (carrying.length === 0) throw new Error(diagnoseContains(observed, expected));
  return carrying;
}

// An empty collection fails: nothing happened, so nothing carries the expected values.
export function assertAllCarry(observed: readonly unknown[], expected: unknown): readonly unknown[] {
  if (observed.length === 0) throw new Error(`Expected every element to carry ${formatValue(expected)}, but no element was observed.`);
  const others = observed.filter((element) => !matchesDeep(element, expected));
  if (others.length > 0) throw new Error(diagnoseEvery(observed, others, expected));
  return observed;
}

export function assertCount(observed: readonly unknown[], expected: number, selection?: Selection): readonly unknown[] {
  if (observed.length !== expected) throw new Error(diagnoseCount(observed, `${expected}`, selection));
  return observed;
}

export function assertAtLeast(observed: readonly unknown[], minimum: number, selection?: Selection): readonly unknown[] {
  if (observed.length < minimum) throw new Error(diagnoseCount(observed, `at least ${minimum}`, selection));
  return observed;
}

export function assertEmpty(observed: readonly unknown[]): void {
  if (observed.length > 0) throw new Error(`Expected an empty collection, but it holds ${observed.length} element(s): ${formatElements(observed)}.`);
}

export function assertExactlyInOrder(observed: readonly unknown[], expected: readonly ExpectedElement[]): readonly unknown[] {
  assertExactly(observed, expected);
  const misplaced = expected.findIndex((wanted, position) => !wanted.matches(observed[position]));
  if (misplaced === -1) return observed;
  const wanted = expected[misplaced] as ExpectedElement;
  const differences = wanted.keyed ? wanted.differences(observed[misplaced]) : [`expected ${wanted.shown()} ≠ observed ${formatValue(observed[misplaced])}`];
  throw new Error(`The expected elements were all observed, in another order. The element at position ${misplaced + 1} differs — ${differences.join('; ')}.`);
}

interface ElementPairing {
  readonly missing: readonly ExpectedElement[];
  readonly unexpected: readonly unknown[];
  readonly paired: readonly unknown[];
}

function pairElements(observed: readonly unknown[], expected: readonly ExpectedElement[]): ElementPairing {
  const pairing = pairOneToOne(expected.length, observed.length, (wanted, element) =>
    (expected[wanted] as ExpectedElement).matches(observed[element]),
  );
  const unpaired = new Set(pairing.unpairedObserved);
  return {
    missing: pairing.unpairedExpected.map((index) => expected[index] as ExpectedElement),
    unexpected: pairing.unpairedObserved.map((index) => observed[index]),
    paired: observed.filter((_, index) => !unpaired.has(index)),
  };
}

// Two identical rows expected, one observed: the second is not "different", it is the same one counted twice.
function alreadyTaken(element: ExpectedElement, observed: readonly unknown[]): string[] {
  const carrying = observed.filter((candidate) => element.matches(candidate)).length;
  if (carrying === 0) return [];
  return [`${element.shown()} is carried by ${carrying} observed element(s), each already paired with another expected one`];
}

/**
 * For each missing element, the leftover observed one closest to it and the keys they differ on:
 * `{"sku":"A",…}` against `{"sku":"B",…}` hides a one-field typo in two lines of JSON. Each observed
 * element serves one missing element; only elements sharing at least one key are compared.
 */
function closestDifferences(missing: readonly ExpectedElement[], candidates: readonly unknown[]): string[] {
  const leftover = [...candidates];
  const differences: string[] = [];
  for (const wanted of missing) {
    const closest = closestTo(wanted, leftover);
    if (closest === undefined) continue;
    leftover.splice(leftover.indexOf(closest), 1);
    differences.push(`the closest to ${wanted.shown()} differs on — ${wanted.differences(closest).join('; ')}`);
  }
  return differences;
}

function formatList(shown: readonly string[]): string {
  const rest = shown.length > SHOWN_ELEMENTS ? `, … (+${shown.length - SHOWN_ELEMENTS})` : '';
  return `[${shown.slice(0, SHOWN_ELEMENTS).join(', ')}${rest}]`;
}

function joinParts(parts: readonly string[]): string {
  return parts.filter((part) => part !== '').join(' — ') + '.';
}

function formatElements(elements: readonly unknown[]): string {
  return formatList(elements.map(formatValue));
}

function diagnoseContains(elements: readonly unknown[], expected: unknown): string {
  // A scalar or an expression has no key: per-key differences would print nothing.
  if (!isPartialRecord(expected)) {
    const wanted = `${expected instanceof RegExp || isInstantExpectation(expected) || isValueConstraint(expected) ? 'matches' : 'equals'} ${formatValue(expected)}`;
    if (elements.length === 0) return `No observed element ${wanted} (empty collection).`;
    return `No observed element ${wanted}; observed: ${formatElements(elements)}.`;
  }
  const wanted = formatSubset(expected);
  if (elements.length === 0) return `No observed element matches ${wanted} (empty collection).`;
  const diffs = differingKeys(closestElement(elements, expected), expected);
  const withoutZone = dateWithoutZoneOf([expectedValue(expected)], elements);
  return `No element matches ${wanted}; the closest one differs on — ${diffs.join('; ')}.${withoutZone === undefined ? '' : ` ${withoutZone}.`}`;
}

function diagnoseEvery(observed: readonly unknown[], others: readonly unknown[], expected: unknown): string {
  const wanted = formatValue(expected);
  const [first] = others;
  const why = isPartialRecord(expected) ? ` — ${differingKeys(first, expected).join('; ')}` : '';
  return `Expected every element to carry ${wanted}, but ${others.length} of ${observed.length} do(es) not: ${formatValue(first)}${why}.`;
}

function formatSubset(subset: Readonly<Record<string, unknown>>): string {
  return `{ ${Object.entries(subset).map(([key, value]) => `${key}: ${formatField(subset, key, value)}`).join(', ')} }`;
}

export function formatSpec(spec: Readonly<Record<string, unknown>>): string {
  return `{ ${Object.keys(spec).map((column) => `${column}: ${shownField(spec, column)}`).join(', ')} }`;
}

export function shownField(row: Readonly<Record<string, unknown>>, column: string): string {
  const value = row[column];
  if (value === null || value === undefined) return 'null';
  if (isMaskedField(row, column, value)) return REDACTED;
  if (typeof value === 'string') return `"${withoutSecrets(value)}"`;
  if (typeof value === 'object') return formatValue(value);
  return String(value);
}

// With no element matching the selection, what was there is listed, so that the collection does not look empty.
function diagnoseCount(elements: readonly unknown[], expected: string, selection?: Selection): string {
  const criteria = selection?.criteria ?? [];
  const scope = criteria.length === 0 ? '' : ` where ${criteria.map((criterion) => (isPartialRecord(criterion) ? formatSpec(criterion) : formatValue(criterion))).join(' and ')}`;
  if (selection === undefined) return `Expected ${expected} element(s), observed ${elements.length}: ${formatElements(elements)}.`;
  if (elements.length === 0) return `Expected ${expected} element(s)${scope}, none matches among the ${selection.among.length} observed: ${formatElements(selection.among)}.`;
  return `Expected ${expected} element(s)${scope}, observed ${elements.length}: ${formatElements(elements)}.${closestLeftOut(elements, selection)}`;
}

function closestLeftOut(kept: readonly unknown[], { among, criteria }: Selection): string {
  const named = criteria.filter(isPartialRecord);
  const leftOut = among.filter((element) => !kept.includes(element));
  if (leftOut.length === 0) return '';
  const closeness = (element: unknown): number => named.reduce((carried, criterion) => carried + matchingKeyCount(element, criterion), 0);
  const closest = leftOut.reduce((best, element) => (closeness(element) > closeness(best) ? element : best));
  const differences = named.flatMap((criterion) => differingKeys(closest, criterion));
  return differences.length === 0 ? '' : ` Left out of the ${among.length} observed, the closest differs on — ${differences.join('; ')}.`;
}
