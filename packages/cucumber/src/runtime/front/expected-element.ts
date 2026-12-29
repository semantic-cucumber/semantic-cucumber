import { InstantBound, isInstantExpectation } from '../../vocabulary/time/instant';
import { differingKeys, formatField, formatValue, matchingKeyCount } from './closest-element';
import { isKeyed, isPartialRecord, matchesDeep, matchesUnderAField } from '../fact-checks/deep-subset';
import { cellMatches, quoteCell } from '../../vocabulary/table-cells/gherkin-cell';
import { DateConstraint } from '../../vocabulary/expected-values/value-is';
import { dateWithoutZoneHint } from '../../vocabulary/table-cells/timestamp-cell';
import { isInstantText } from '../../vocabulary/time/instant-text';

export type ExpectedRow = Record<string, string>;

export interface ExpectedTable {
  hashes(): ExpectedRow[];
}

/**
 * One element an assertion looks for, written in code or in a DataTable: the two follow their own rule, and
 * the assertions pair and diagnose them alike.
 */
export interface ExpectedElement {
  readonly value: unknown;
  readonly fromTable: boolean;
  matches(observed: unknown): boolean;
  /** Whether the expected element names fields, so that an observed element can be closer than another. */
  readonly keyed: boolean;
  closeness(observed: unknown): number;
  differences(observed: unknown): string[];
  shown(): string;
}

function isExpectedTable(value: unknown): value is ExpectedTable {
  return typeof value === 'object' && value !== null && typeof (value as ExpectedTable).hashes === 'function';
}

/** A list is an array, a DataTable, or a DocString decoded into an array; anything else is one element. */
export function expectedListOf(expected: unknown): ExpectedElement[] | undefined {
  if (isExpectedTable(expected)) return expected.hashes().map(expectedRow);
  if (Array.isArray(expected)) return expected.map(expectedValue);
  return undefined;
}

export function expectedValue(value: unknown): ExpectedElement {
  return {
    value,
    fromTable: false,
    matches: (observed) => matchesDeep(observed, value),
    keyed: isPartialRecord(value),
    closeness: (observed) => (isPartialRecord(value) ? matchingKeyCount(observed, value) : 0),
    differences: (observed) => (isPartialRecord(value) ? differingKeys(observed, value) : []),
    shown: () => formatValue(value),
  };
}

function expectedRow(row: ExpectedRow): ExpectedElement {
  const cells = Object.entries(row);
  const cellOf = (observed: unknown, column: string): unknown => (isKeyed(observed) ? observed[column] : undefined);
  return {
    value: row,
    fromTable: true,
    matches: (observed) => rowMatches(row, observed),
    keyed: cells.length > 0,
    closeness: (observed) => cells.filter(([column, cell]) => cellMatches(cell, cellOf(observed, column))).length,
    differences: (observed) =>
      cells
        .filter(([column, cell]) => !cellMatches(cell, cellOf(observed, column)))
        .map(([column, cell]) => `${column}: expected ${quoteCell(cell)} ≠ observed ${formatField(observed, column, cellOf(observed, column))}`),
    shown: () => `{ ${cells.map(([column, cell]) => `${column}: ${quoteCell(cell)}`).join(', ')} }`,
  };
}

function rowMatches(expected: ExpectedRow, actual: unknown): boolean {
  if (!isKeyed(actual)) return false;
  return Object.entries(expected).every(([column, cell]) => cellMatches(cell, actual[column]));
}

/** The observed element closest to the expected one, or undefined when none shares anything with it. */
export function closestTo(expected: ExpectedElement, observed: readonly unknown[]): unknown {
  if (!expected.keyed || observed.length === 0) return undefined;
  const closest = observed.reduce((best, element) => (expected.closeness(element) > expected.closeness(best) ? element : best), observed[0]);
  return expected.closeness(closest) > 0 ? closest : undefined;
}

/**
 * `table.hashes()` turns every cell into text: compared as code, `"2"` never equals `2`. The DataTable itself is read
 * towards the observed type, which is what the author meant.
 */
export function hashesHint(missing: readonly ExpectedElement[], observed: readonly unknown[]): string | undefined {
  for (const expected of missing) {
    if (expected.fromTable || !isTextRecord(expected.value)) continue;
    const text = expected.value;
    const element = observed.find((candidate) => rowMatches(text, candidate));
    if (element === undefined) continue;
    const [column, cell] = Object.entries(text).find(([key, value]) => !matchesDeep((element as Record<string, unknown>)[key], value)) ?? [];
    if (column === undefined) continue;
    const seen = (element as Record<string, unknown>)[column];
    return `"${cell}" (text) vs ${formatValue(seen)} (${typeof seen}): pass the DataTable itself, not table.hashes().`;
  }
  return undefined;
}

// Only for an observed element that would match but for that date: any other one would name a cause that is not it.
export function dateWithoutZoneOf(missing: readonly ExpectedElement[], observed: readonly unknown[]): string | undefined {
  for (const expected of missing) {
    const fields = instantFieldsOf(expected);
    if (fields === undefined) continue;
    for (const element of observed.filter(isKeyed)) {
      const hints: (string | undefined)[] = fields.map(({ column, written, comparesDates }) => (comparesDates ? dateWithoutZoneHint(column, written, element[column]) : undefined));
      const othersMatch = fields.every(({ column, matches }, index) => hints[index] !== undefined || matches(element[column]));
      const hint = hints.find((each) => each !== undefined);
      if (othersMatch && hint !== undefined) return hint;
    }
  }
  return undefined;
}

interface ExpectedField {
  readonly column: string;
  readonly written: string;
  readonly comparesDates: boolean;
  readonly matches: (actual: unknown) => boolean;
}

// A row of a DataTable gives every cell; an object written in code, its fields, an instant by its words, a bound of
// dates as the author wrote it.
function instantFieldsOf(expected: ExpectedElement): readonly ExpectedField[] | undefined {
  const { value } = expected;
  if (expected.fromTable) return isTextRecord(value) ? Object.entries(value).map(([column, cell]) => ({ column, written: cell, comparesDates: isInstantText(cell), matches: (actual) => cellMatches(cell, actual) })) : undefined;
  if (!isPartialRecord(value)) return undefined;
  return Object.entries(value).map(([column, field]) => ({ column, ...writtenFormOf(field), matches: (actual: unknown) => matchesUnderAField(actual, field) }));
}

function writtenFormOf(field: unknown): { readonly written: string; readonly comparesDates: boolean } {
  if (field instanceof InstantBound) return { written: field.instant.written, comparesDates: true };
  if (isInstantExpectation(field)) return { written: field.written, comparesDates: true };
  if (field instanceof DateConstraint) return { written: field.description, comparesDates: true };
  return { written: '', comparesDates: false };
}

function isTextRecord(value: unknown): value is ExpectedRow {
  return isKeyed(value) && Object.values(value).every((cell) => typeof cell === 'string');
}
