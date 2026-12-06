import { StateObservable } from '../core/state';

/**
 * Columns, never a predicate: a function would make the identity invisible to the analysis. Not necessarily the
 * primary key: a free query has none, and a domain may identify by a business key. The library does not check it.
 */
export type RowKey<R> = keyof R | readonly (keyof R)[];

/**
 * A state read by a query — rows of a table, documents of a collection — compared
 * from one instant to the next. Shared by every store: only how the rows are read
 * differs, never how they are identified.
 */
export class SliceObservable<R extends object> extends StateObservable<R> {
  constructor(
    readonly name: string,
    private readonly read: () => Promise<R[]>,
    private readonly key?: RowKey<R>,
    fingerprint?: () => Promise<string>,
  ) {
    super();
    // Defined only when the source can hash cheaply: the observation duck-types it,
    // and its absence means "fall back to reading the rows".
    if (fingerprint !== undefined) this.fingerprint = fingerprint;
  }

  protected rows(): Promise<readonly R[]> {
    return this.read();
  }

  protected override identity(row: R): string {
    if (this.key === undefined) return super.identity(row);

    const columns: readonly (keyof R)[] = Array.isArray(this.key)
      ? (this.key as readonly (keyof R)[])
      : [this.key as keyof R];

    // A serialized array, not a concatenation: ('a', 'bc') and ('ab', 'c') would otherwise match silently.
    return JSON.stringify(columns.map((column) => row[column]));
  }
}
