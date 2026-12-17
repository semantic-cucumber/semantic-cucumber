import { inspect } from 'node:util';
import { capitalizeFirst } from '../../support/text/capitalize-first';
import { differingKeys, exactDifferences, formatValue } from '../front/closest-element';
import { expectedListOf, type ExpectedElement } from '../front/expected-element';
import { assertAllCarry, assertAtLeast, assertContains, assertCount, assertEmpty, assertExactly, assertExactlyInOrder } from '../fact-checks/collection-checks';
import { Instant, InstantBound, type InstantExpectation } from '@semantic-cucumber/system';
import { isInstantExpectation } from '@semantic-cucumber/system/internal';
import { equalsDeep, fieldHoldingABound, fieldHoldingAnExpression, isKeyed, isPartialRecord, matchesDeep, sameValue } from '../fact-checks/deep-subset';
import { type Expected, type ExpectedTable, type Subset, type Whole, type Widened } from '../fact-checks/row-match';
import { isShownByAView, observed, type Subject } from './observed';
import { isWholeReading, rootProvenance, type AttemptReading, type Provenance } from './provenance';
import { dataOf } from './read-only-view';
import { check } from './verification';

interface FreeCheck<Observed> {
  // Not `void` alone: a function that returns its verdict would then compile, and its false pass for a success.
  satisfy(verify: (observed: Observed) => void | undefined): void;
}

export interface CollectionVocabulary<Element = unknown, Seen = Element> extends FreeCheck<readonly Seen[]> {
  contain(expected: Expected<Element>): void;
  containExactly(expected: readonly NoInfer<Subset<Element>>[] | ExpectedTable): void;
  containExactlyInOrder(expected: readonly NoInfer<Subset<Element>>[] | ExpectedTable): void;
  allMatch(expected: NoInfer<Subset<Element>>): void;
  haveCount(expected: number): void;
  haveAtLeast(minimum: number): void;
  beEmpty(): void;
}

export interface ObjectVocabulary<Observed = unknown, Seen = Observed> extends FreeCheck<Seen> {
  match(expected: NoInfer<Subset<Observed>>): void;
  equal(expected: NoInfer<Whole<Observed>>): void;
}

// A text is matched by an expression or an instant, a date by an instant; a value read without its type by either.
type ExpressionOf<Value> = unknown extends Value ? RegExp | InstantExpectation : Value extends string ? RegExp | InstantExpectation : Value extends Date ? InstantExpectation : never;

/** The checks of a value no view can show: a text, a number, a date, bytes, nothing. */
export interface ValueVocabulary<Value = unknown> extends FreeCheck<Value> {
  equal(expected: NoInfer<Widened<Value>> | (Value extends string | Date ? Instant : never)): void;
  match(expression: ExpressionOf<Value>): void;
}

interface NatureRead<RefusedChecks extends string> {
  readonly read: string;
  readonly refused: {
    readonly verifying: string;
    /** Each check of the other nature, with the check that asks the same of what was read, when there is one. */
    readonly checks: Readonly<Record<RefusedChecks, string | undefined>>;
  };
}

const ONE_OBJECT: NatureRead<Exclude<keyof CollectionVocabulary, 'satisfy'>> = {
  read: 'one object',
  refused: {
    verifying: 'a list',
    checks: { contain: 'match', containExactly: 'equal', containExactlyInOrder: 'equal', allMatch: 'match', haveCount: undefined, haveAtLeast: undefined, beEmpty: undefined },
  },
};

const A_VALUE: NatureRead<Exclude<keyof CollectionVocabulary, 'satisfy'>> = {
  read: 'a value that is no object nor list',
  refused: {
    verifying: 'a list',
    checks: { contain: undefined, containExactly: undefined, containExactlyInOrder: undefined, allMatch: undefined, haveCount: undefined, haveAtLeast: undefined, beEmpty: undefined },
  },
};

const A_LIST: NatureRead<Exclude<keyof ObjectVocabulary, 'satisfy'>> = {
  read: 'a list',
  refused: { verifying: 'one object', checks: { match: 'contain', equal: 'containExactly' } },
};

export function vocabularyOf(subject: Subject): CollectionVocabulary | ObjectVocabulary {
  return Array.isArray(subject.data) ? collectionVocabulary(subject.data, subject) : objectVocabulary(subject);
}

/** Checks that are asked of the whole of what was handed over, and of no part of it. */
type ChecksOfTheWhole = (provenance: Provenance) => object;

const noMoreChecks: ChecksOfTheWhole = () => ({});

/**
 * What the library hands a callback whole. A text or a number reached by a field cannot bear `should` and stay itself,
 * so it is verified on what holds it, but what the library hands over is its own to choose: a value no view can show
 * is handed by what carries its checks.
 */
export function handedOver(read: unknown, reading: AttemptReading, checksOfTheWhole: ChecksOfTheWhole = noMoreChecks): unknown {
  const data = dataOf(read);
  if (!isShownByAView(data)) {
    const provenance = rootProvenance(reading);
    return Object.freeze({ should: Object.assign(valueVocabulary(data, provenance), checksOfTheWhole(provenance)) });
  }
  return observed(data, reading, (subject) => {
    const checks = vocabularyOf(subject);
    return isWholeReading(subject.provenance) ? Object.assign(checks, checksOfTheWhole(subject.provenance)) : checks;
  });
}

function valueVocabulary(value: unknown, provenance: Provenance): ValueVocabulary {
  return refusingTheOtherNature(provenance, A_VALUE, {
    equal: (expected) => check(provenance, 'equal', () => assertSameValue(value, expected)),
    match: (expression) => check(provenance, 'match', () => assertMatchedBy(value, expression)),
    satisfy: (verify) => check(provenance, 'satisfy', () => refusingAVerdict(verify(value))),
  });
}

// An instance of a class is held as it is, and its fields are compared as those of an object: `equalsDeep` and
// `matchesDeep` read them key by key.
function assertSameValue(value: unknown, expected: unknown): void {
  if (expected instanceof RegExp && typeof value === 'string') throw new Error('The expected value is an expression, and equal compares whole values. Use match.');
  if (expected instanceof InstantBound) throw new Error('The expected value is a bound, and equal compares whole values. Use match.');
  // A value written within a second of the instant is that instant: a column often keeps whole seconds only.
  if (expected instanceof Instant) {
    if (!matchesDeep(value, expected)) throw new Error(`Expected ${formatValue(expected)}, read ${formatValue(value)}.`);
    return;
  }
  if (isKeyed(value) && isPartialRecord(expected)) return void assertIs(value, expected);
  if (!sameValue(value, expected)) throw new Error(`Expected ${formatValue(expected)}, read ${formatValue(value)}.`);
}

function assertMatchedBy(value: unknown, expected: unknown): void {
  if (isKeyed(value) && isPartialRecord(expected)) return void assertCarries(value, expected);
  if (isInstantExpectation(expected)) {
    if (!matchesDeep(value, expected)) throw new Error(`Expected a date ${formatValue(expected)}, read ${formatValue(value)}.`);
    return;
  }
  if (!(expected instanceof RegExp)) throw new Error('What was read is no object, and match expects an expression of it. For a whole value, use equal.');
  if (!matchesDeep(value, expected)) throw new Error(`Expected a text matching ${formatValue(expected)}, read ${formatValue(value)}.`);
}

function collectionVocabulary(elements: readonly unknown[], { view, provenance }: Subject): CollectionVocabulary {
  return refusingTheOtherNature(provenance, A_LIST, {
    contain: (expected) => check(provenance, 'contain', () => assertContains(elements, verifyingSomething(expected)), 'kept'),
    containExactly: (expected) => check(provenance, 'containExactly', () => assertExactly(elements, expectedList(expected)), elements),
    containExactlyInOrder: (expected) => check(provenance, 'containExactlyInOrder', () => assertExactlyInOrder(elements, expectedList(expected)), elements),
    allMatch: (expected) => check(provenance, 'allMatch', () => assertAllCarry(elements, expected), elements),
    haveCount: (expected) => check(provenance, 'haveCount', () => ofASelection(provenance, assertCount(elements, expected, provenance.selection)), elements),
    haveAtLeast: (minimum) => check(provenance, 'haveAtLeast', () => ofASelection(provenance, assertAtLeast(elements, oneAtLeast(minimum), provenance.selection)), elements),
    beEmpty: () => check(provenance, 'beEmpty', () => assertEmpty(elements), elements),
    satisfy: (verify) => check(provenance, 'satisfy', () => refusingAVerdict(verify(view as readonly unknown[]))),
  });
}

export function objectVocabulary({ data, view, provenance }: Subject): ObjectVocabulary {
  return refusingTheOtherNature(provenance, ONE_OBJECT, {
    match: (expected) => check(provenance, 'match', () => assertCarries(data, expected), [data]),
    equal: (expected) => check(provenance, 'equal', () => assertIs(data, expected), [data]),
    satisfy: (verify) => check(provenance, 'satisfy', () => refusingAVerdict(verify(view))),
  });
}

// Left out of what the vocabulary lists: they verify nothing of what was read, and only answer the author who took it
// for the other nature, where the engine would say "is not a function" without the place. Writable, since the states
// of an element are assigned over this vocabulary.
function refusingTheOtherNature<Vocabulary extends object>(provenance: Provenance, { read, refused }: NatureRead<string>, vocabulary: Vocabulary): Vocabulary {
  for (const [verb, asksTheSame] of Object.entries(refused.checks)) {
    const remedy = asksTheSame === undefined ? '' : ` On ${read}, use ${asksTheSame}.`;
    const refuse = (): never => {
      throw new Error(`${capitalizeFirst(read)} was read there, and ${verb} verifies ${refused.verifying}.${remedy}`);
    };
    Object.defineProperty(vocabulary, verb, { value: () => check(provenance, verb, refuse), writable: true, configurable: true });
  }
  return vocabulary;
}

function assertCarries(observed: object, expected: unknown): readonly unknown[] {
  const wanted = oneExpectedObject(expected);
  if (!matchesDeep(observed, wanted)) throw new Error(`It differs on — ${differingKeys(observed, wanted).join('; ')}.`);
  return [observed];
}

function assertIs(observed: object, expected: unknown): readonly unknown[] {
  const wanted = oneExpectedObject(expected);
  const expressionField = fieldHoldingAnExpression(wanted);
  if (expressionField !== undefined) throw new Error(`The expected value gives an expression for ${expressionField}, and equal compares whole values. Use match.`);
  const boundField = fieldHoldingABound(wanted);
  if (boundField !== undefined) throw new Error(`The expected value gives a bound for ${boundField}, and equal compares whole values. Use match.`);
  if (!equalsDeep(observed, wanted)) throw new Error(`It differs on — ${exactDifferences(observed, wanted).join('; ')}.`);
  return [observed];
}

function oneExpectedObject(expected: unknown): Readonly<Record<string, unknown>> {
  if (isPartialRecord(expected)) return expected;
  throw new Error(`The expected value is ${Array.isArray(expected) ? 'a list' : 'no plain object'}, and one object is compared with one expected object.`);
}

function verifyingSomething(expected: unknown): unknown {
  if (Array.isArray(expected) && expected.length === 0) {
    throw new Error('The expected list is empty, so nothing would be verified. To verify that nothing was observed, use beEmpty.');
  }
  return expected;
}

function oneAtLeast(minimum: number): number {
  if (minimum < 1) throw new Error(`At least ${minimum} element(s) is true of any collection, so nothing would be verified.`);
  return minimum;
}

function expectedList(expected: unknown): readonly ExpectedElement[] {
  const list = expectedListOf(expected);
  if (list === undefined) throw new Error('The expected value is no list. Give an array or the DataTable of the step.');
  return list;
}

// A count points at elements only when `where` said by which values they were selected.
function ofASelection(provenance: Provenance, elements: readonly unknown[]): readonly unknown[] {
  return provenance.selection === undefined ? [] : elements;
}

function refusingAVerdict(returned: unknown): void {
  if (returned === undefined) return;
  if (returned instanceof Promise) {
    returned.catch(() => undefined);
    throw new Error('The function returned a promise, and a check is made at once. Wait in the callback of the step, then verify.');
  }
  throw new Error(`The function returned ${inspect(returned)}, and a check fails by throwing. Use an assertion inside it, the assert of Node for instance.`);
}
