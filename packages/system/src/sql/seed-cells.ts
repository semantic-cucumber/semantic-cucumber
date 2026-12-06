import type { ColumnType } from './column-types';

/** SQL NULL, the token a Then reads the same way. */
export const NULL_CELL = '<null>';

/** What a DataTable gives a seed: its rows, each cell a text. Cucumber's `DataTable` is one. */
export interface CellTable {
  hashes(): readonly Readonly<Record<string, string>>[];
}

/** The instant a cell names (`now`, `3 days ago`, `in 2 hours`), read from the scenario's clock; undefined otherwise. */
export type InstantReader = (cell: string) => Date | undefined;

/**
 * The cucumber package holds the scenario's clock and this package must not depend on it: a seed's `3 days ago` has to
 * be the instant a Then's `3 days ago` compares to, so the reader comes from there.
 */
let instantOf: InstantReader = () => undefined;

export function useCellInstants(read: InstantReader): void {
  instantOf = read;
}

/** For tests, which must not leak into each other. */
export function forgetCellInstants(): void {
  instantOf = () => undefined;
}

export function isCellTable(value: unknown): value is CellTable {
  return typeof value === 'object' && value !== null && typeof (value as Partial<CellTable>).hashes === 'function';
}

/**
 * A date written under an integer column is the epoch in milliseconds. The other way round stays refused:
 * a number is never read as a date.
 */
export function cellValue(cell: string, type: ColumnType, place: string): unknown {
  if (cell === NULL_CELL) return null;
  if (type === 'string') return cell;
  if (cell === '') throw unreadableCell(place, cell, type, `an empty cell is text; write ${NULL_CELL} for NULL, or leave the column out`);

  switch (type) {
    case 'number':
      return instantOf(cell)?.getTime() ?? numberOf(cell, place);
    case 'boolean':
      return booleanOf(cell, place);
    case 'json':
      return jsonTextOf(cell, place);
    case 'date':
      return instantOf(cell) ?? cell;
  }
}

function numberOf(cell: string, place: string): number {
  const value = Number(cell);
  if (Number.isNaN(value)) throw unreadableCell(place, cell, 'number', 'write a number, or an instant such as "now" or "3 days ago"');
  return value;
}

function booleanOf(cell: string, place: string): boolean {
  if (cell === 'true') return true;
  if (cell === 'false') return false;
  throw unreadableCell(place, cell, 'boolean', 'write true or false');
}

// The text is written, not the parsed value: a JSON string parsed to `abc` would no longer be JSON in the column.
function jsonTextOf(cell: string, place: string): string {
  try {
    JSON.parse(cell);
    return cell;
  } catch {
    throw unreadableCell(place, cell, 'json', 'write a JSON value');
  }
}

function unreadableCell(place: string, cell: string, type: ColumnType, hint: string): Error {
  return new Error(`${place}: the cell "${cell}" cannot be written to a ${type} column: ${hint}.`);
}
