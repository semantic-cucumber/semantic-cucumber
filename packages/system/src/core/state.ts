import { diffRows, type RowsDelta } from './row-diff';
import type { Observable, ObservableForm, SemanticFamily } from './system';
import { BUILT_BY_SEMANTIC_CUCUMBER } from './built-by-library';

export const ROW_IDENTITY = Symbol('row identity');

/**
 * A store keeps no history, so the mark is the state itself and the delta a comparison. The subclass says which rows
 * to look at: "the database" cannot be snapshotted, "this order's shipments" can.
 */
export abstract class StateObservable<R> implements Observable<readonly R[], RowsDelta<R>> {
  abstract readonly name: string;

  readonly [BUILT_BY_SEMANTIC_CUCUMBER] = true as const;

  /** A state costs a query: snapshotted only when a sentence names it. */
  readonly form: ObservableForm = 'state';

  readonly semanticFamily: SemanticFamily = 'stored';

  protected abstract rows(): Promise<readonly R[]>;

  /**
   * An optional cheap change signal — a scalar that moves iff the slice changed.
   *
   * Set by a source that can compute it without reading the rows (a SQL count +
   * content hash). When present, a declared state can be watched every scenario to
   * spot an untested write, without a full read on the tables that did not change.
   * Absent by default: the observation then falls back to reading the rows.
   */
  fingerprint?: () => Promise<string>;

  /** The whole content by default, so a modified row counts as a removal and an addition; a keyed view overrides it. */
  protected identity(row: R): string {
    return JSON.stringify(row);
  }

  /** For the library alone: an engine overrides `identity`, protected, and a public one would break its override. */
  [ROW_IDENTITY](row: R): string {
    return this.identity(row);
  }

  mark(): Promise<readonly R[]> {
    return this.rows() as Promise<readonly R[]>;
  }

  async since(mark: readonly R[]): Promise<RowsDelta<R>> {
    return diffRows(mark, await this.rows(), (row) => this.identity(row));
  }
}

export type { RowsDelta };
