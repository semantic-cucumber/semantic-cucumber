import { isComposite } from './composite';
import type { RowsDelta } from './row-diff';
import { withoutSecrets } from './sensitive-values';

/**
 * What a state kept under one name keeps now, where that changed since its mark: a value, with no rows to diff. A key
 * emptied by the act would otherwise read as the « 0 entries » of a journal nobody wrote to.
 */
export class KeptNow<Value = unknown> {
  constructor(readonly value: Value) {}
}

/** Lives beside the shapes it reads, so that a single place knows what "having moved" means. */
export function hasMoved(delta: unknown): boolean {
  // `!== 0`, not `> 0`: an unrecognized shape returns `-1` and counts as a move. Concluding "nothing" on a shape that
  // cannot be read would be a claim the final report must never make.
  return countOf(delta) !== 0;
}

/** `-1` for an unrecognized shape: a third-party system returns what it wants, and "nothing" would be a claim. */
export function countOf(delta: unknown): number {
  if (Array.isArray(delta)) return delta.length;

  // Recursive, since a composite can hold another; `-1` as soon as one part is unreadable.
  if (isComposite(delta)) {
    const parts = Object.values(delta.byLeaf).map(countOf);
    return parts.includes(-1) ? -1 : parts.reduce((total, part) => total + part, 0);
  }

  if (isRowsDelta(delta)) {
    const { created, updated, removed } = delta as Partial<RowsDelta<unknown>>;
    return (created?.length ?? 0) + (updated?.length ?? 0) + (removed?.length ?? 0);
  }

  return delta === undefined ? 0 : -1;
}

/**
 * A composite's entries are its parts' entries, flattened, so a sentence can speak of the whole box without knowing it
 * is composite. A state's delta, or a shape it cannot read, is refused: an empty list would say nothing happened, and a
 * check written on it would pass while rows were created.
 */
export function entriesOf(delta: unknown): unknown[] {
  if (delta === undefined) return [];
  if (Array.isArray(delta)) return delta;
  if (isComposite(delta)) return Object.values(delta.byLeaf).flatMap(entriesOf);
  if (isRowsDelta(delta)) throw new Error("entriesOf reads a log, such as calls or messages: a state's delta has no entries. Read its created, updated and removed rows.");
  throw new Error(`entriesOf reads a log, such as calls or messages, or a composite of logs: it cannot read ${JSON.stringify(withoutSecrets(delta))}.`);
}

function isRowsDelta(delta: unknown): boolean {
  if (typeof delta !== 'object' || delta === null) return false;
  const { created, updated, removed } = delta as Partial<RowsDelta<unknown>>;
  return Array.isArray(created) || Array.isArray(updated) || Array.isArray(removed);
}

/** What an absence checked without a filter runs. */
export function assertNoChange(delta: unknown): void {
  const count = countOf(delta);
  if (count === 0) return;

  throw new Error(
    count < 0
      ? `Expected: nothing during this When. The system returned ${JSON.stringify(withoutSecrets(delta))}.`
      : `Expected: nothing during this When. Found: ${count} — ${describeDelta(delta)}.`,
  );
}

const SHOWN_ROWS = 3;

/** What can be shown of a delta without knowing the system: each leaf of a composite named, its rows listed. */
export function describeDelta(delta: unknown): string {
  if (Array.isArray(delta)) return JSON.stringify(withoutSecrets(delta.slice(0, SHOWN_ROWS)));

  if (isComposite(delta)) {
    return Object.entries(delta.byLeaf)
      .filter(([, part]) => countOf(part) !== 0)
      .map(([leaf, part]) => `${leaf}: ${describeDelta(part)}`)
      .join('; ');
  }

  const { created = [], updated = [], removed = [] } = delta as Partial<RowsDelta<unknown>>;
  return [
    rowsOf('creation', created),
    rowsOf('update', updated),
    rowsOf('removal', removed),
  ]
    .filter((part) => part !== '')
    .join(', ');
}

function rowsOf(kind: string, rows: readonly unknown[]): string {
  if (rows.length === 0) return '';
  const more = rows.length > SHOWN_ROWS ? ` and ${rows.length - SHOWN_ROWS} more` : '';
  return `${rows.length} ${kind}(s) ${JSON.stringify(withoutSecrets(rows.slice(0, SHOWN_ROWS)))}${more}`;
}
