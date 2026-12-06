/**
 * Three lists rather than a count: a When that removes as much as it creates is not a When without effect.
 * `updated` fills only when a key is declared; without one, a modified row counts as a removal and a creation. Before
 * this field, a keyed modification counted for nothing and `none()` passed.
 */
export interface RowsDelta<R> {
  readonly created: R[];
  readonly updated: { readonly before: R; readonly after: R }[];
  readonly removed: R[];
}

/**
 * A multiset comparison: rows of equal identity cancel one by one, so three copies before and five after give two
 * creations, not zero. A table without a primary key read by `SELECT *` regularly holds such copies.
 */
export function diffRows<R>(
  before: readonly R[],
  after: readonly R[],
  identity: (row: R) => string,
): RowsDelta<R> {
  // The rows themselves rather than a counter, so contents can be compared and a modification seen.
  const remaining = new Map<string, R[]>();
  for (const row of before) {
    const key = identity(row);
    const queue = remaining.get(key);
    if (queue === undefined) remaining.set(key, [row]);
    else queue.push(row);
  }

  const created: R[] = [];
  const updated: { before: R; after: R }[] = [];

  for (const row of after) {
    const queue = remaining.get(identity(row));
    const previous = queue?.shift();

    if (previous === undefined) created.push(row);
    else if (!same(previous, row)) updated.push({ before: previous, after: row });
  }

  const removed = [...remaining.values()].flat();

  return { created, updated, removed };
}

function same<R>(a: R, b: R): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}
