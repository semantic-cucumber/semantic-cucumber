import { isMaskedField, REDACTED, withoutSecrets } from '@semantic-cucumber/system/internal';
import { isValueConstraint } from '../../vocabulary/expected-values/value-is';
import { isInstantExpectation } from '../../vocabulary/time/instant';
import { equalsDeep, fieldsOfEither, isFieldless, isKeyed, isPartialRecord, matchesUnderAField } from '../fact-checks/deep-subset';

/**
 * The leaves of an expected object, each with its path: a nested object is walked, an array or a scalar
 * is a leaf compared whole. Comparing by leaf is what names `data.owner.lastName` rather than all of
 * `data`, and lets an element that differs on one nested field still be the closest.
 */
function leavesOf(expected: Readonly<Record<string, unknown>>, path: readonly string[] = []): [readonly string[], unknown][] {
  return Object.entries(expected).flatMap(([key, value]): [readonly string[], unknown][] =>
    isPartialRecord(value) && !isFieldless(value) ? leavesOf(value, [...path, key]) : [[[...path, key], value]],
  );
}

function valueAt(element: unknown, path: readonly string[]): unknown {
  return path.reduce<unknown>((value, key) => (isKeyed(value) ? value[key] : undefined), element);
}

/** How many leaves of the expected object this element carries — what makes one element the closest. */
export function matchingKeyCount(element: unknown, expected: Readonly<Record<string, unknown>>): number {
  if (typeof element !== 'object' || element === null) return 0;
  return leavesOf(expected).filter(([path, value]) => matchesUnderAField(valueAt(element, path), value)).length;
}

/** The element carrying the most leaves of the expected object. */
export function closestElement(elements: readonly unknown[], expected: Readonly<Record<string, unknown>>): unknown {
  return [...elements].sort((a, b) => matchingKeyCount(b, expected) - matchingKeyCount(a, expected))[0];
}

/** Each leaf on which the element differs from the expected object: `data.owner.lastName: expected "A" ≠ observed "B"`. */
export function differingKeys(element: unknown, expected: Readonly<Record<string, unknown>>): string[] {
  return leavesOf(expected)
    .filter(([path, value]) => !matchesUnderAField(valueAt(element, path), value))
    .map(([path]) => differenceAt(path, valueAt(expected, path.slice(0, -1)), valueAt(element, path.slice(0, -1))));
}

/** Each field on which the element is not the expected object and nothing more, a field it carries beyond it included. */
export function exactDifferences(element: object, expected: Readonly<Record<string, unknown>>, path: readonly string[] = []): string[] {
  const carried = element as Readonly<Record<string, unknown>>;
  return fieldsOfEither(expected, carried).flatMap((key) => {
    const [observed, wanted] = [carried[key], expected[key]];
    if (isKeyed(observed) && isPartialRecord(wanted)) return exactDifferences(observed, wanted, [...path, key]);
    return equalsDeep(observed, wanted) ? [] : [differenceAt([...path, key], expected, element)];
  });
}

function differenceAt(path: readonly string[], expectedHolder: unknown, observedHolder: unknown): string {
  const key = path[path.length - 1] ?? '';
  const expected = valueAt(expectedHolder, [key]);
  const observed = valueAt(observedHolder, [key]);
  return `${path.join('.')}: expected ${formatField(expectedHolder, key, expected)} ≠ observed ${measureRead(expected, observed)}${formatField(observedHolder, key, observed)}`;
}

function measureRead(expected: unknown, observed: unknown): string {
  return isValueConstraint(expected) ? expected.measureOf(observed) : '';
}

// A field written alone has lost the object that names it: its holder says whether it is a secret.
export function formatField(holder: unknown, key: string, value: unknown): string {
  return isMaskedField(holder, key, value) ? REDACTED : formatValue(value);
}

// A Date written as JSON reads as its ISO text: the message could not tell an expected date from an observed string.
// A failure message reaches the console and the report: it is written without the secrets of what it shows.
export function formatValue(shown: unknown): string {
  if (shown === undefined) return '(absent)';
  // Before the Date: an instant the scenario named is shown in its words, which the author wrote and will look for.
  if (isInstantExpectation(shown) || isValueConstraint(shown)) return shown.description;
  if (shown instanceof Date) return `Date(${Number.isNaN(shown.getTime()) ? 'invalid' : shown.toISOString()})`;
  if (shown instanceof RegExp) return String(shown);
  const value = withoutSecrets(shown);
  const expressions: string[] = [];
  // The replacer reads the raw value: JSON.stringify has already turned a nested Date into its ISO text. It writes a
  // bigint, which JSON refuses, and marks the place of an expression, which JSON would write as an empty object.
  const written = JSON.stringify(value, function (this: Record<string, unknown>, key: string, nested: unknown) {
    const raw = this[key];
    if (typeof raw === 'bigint') return `${raw}n`;
    if (raw instanceof RegExp) return `${EXPRESSION_PLACE}${expressions.push(String(raw)) - 1}`;
    if (isInstantExpectation(raw) || isValueConstraint(raw)) return `${EXPRESSION_PLACE}${expressions.push(raw.description) - 1}`;
    return raw instanceof Date ? formatValue(raw) : nested;
  });
  // Written as JSON, an expression would be a quoted text with its backslashes doubled, and read as an expected text.
  return written?.replace(EXPRESSION_PLACES, (place, index: string) => expressions[Number(index)] ?? place);
}

const EXPRESSION_PLACE = '\uE000expression';
const EXPRESSION_PLACES = new RegExp(`"${EXPRESSION_PLACE}(\\d+)"`, 'g');
