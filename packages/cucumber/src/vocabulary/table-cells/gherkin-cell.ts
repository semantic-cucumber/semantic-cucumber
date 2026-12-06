import { isDeepStrictEqual } from 'node:util';
import { scenarioTimeline, type TimeReference } from '../time/scenario-timeline';
import { timestampCellMatches } from './timestamp-cell';

/**
 * A DataTable is always strings, an observed value is typed. Coercion goes from the observed value: the expected cell is
 * read towards the type the driver gave, so `0017633` in a VARCHAR compares as a string unquoted, and a real NULL never
 * matches the string "null" as `String(row[col]) === value` did. Reading the observed value as text instead would fail
 * on `2.0`, on the key order of a JSON and on a timestamp.
 */

/** SQL NULL, distinct from the string "null" a base could store. */
export const NULL_CELL = '<null>';

/** Present, whatever its value: a generated field. */
export const ANY_CELL = '<any>';

// `<null>` accepts only an absence: without it a real NULL could not be told from the string "null".
export function cellMatches(expected: string, actual: unknown, reference: TimeReference = scenarioTimeline.reference()): boolean {
  if (expected === ANY_CELL) return true;
  if (expected === NULL_CELL) return actual === null || actual === undefined;

  // Never stringified into "null" or "undefined" for an accidental match.
  if (actual === null || actual === undefined) return false;

  const asTimestamp = timestampCellMatches(expected, actual, reference);
  if (asTimestamp !== undefined) return asTimestamp;

  switch (typeof actual) {
    case 'number':
      return expected.trim() !== '' && Number(expected) === actual;
    case 'boolean':
      return (expected === 'true') === actual;
    case 'string':
      return expected === actual;
    case 'object':
      return matchesJson(expected, actual);
    default:
      return expected === String(actual);
  }
}

function matchesJson(expected: string, actual: object): boolean {
  try {
    return isDeepStrictEqual(JSON.parse(expected), actual);
  } catch {
    return false;
  }
}

export function quoteCell(cell: string): string {
  return cell === NULL_CELL || cell === ANY_CELL ? cell : `"${cell}"`;
}
