import type { BuiltBySemanticCucumber } from './built-by-library';

/**
 * What can be measured of a system, not a system itself: a system has observables, and is one only if it chooses to (a
 * journal is; a database, which cannot be snapshotted whole, is not). Only the domain view knows what is worth
 * measuring, so it composes the `Observable` from a driver.
 *
 * `since` rereads the system when called: a `diff(before, after)` would make the caller take the second snapshot, and
 * know when, i.e. know the system. The delta is the proof of causality the step order only suggests.
 */
export interface Observable<M, D> extends BuiltBySemanticCucumber {
  /** Shown in diagnostics: `mysql:shipping`, `kafka:shipping`. */
  readonly name: string;

  /**
   * A `journal` costs a counter, so it is always watched, even where no sentence names it: that is the blind spot of a
   * scenario sending a mail without any mail `Then`. A `state` costs a query, snapshotted only when a sentence names it.
   * A declared property rather than `instanceof`: the package boundary can hold two copies of a class.
   */
  readonly form: ObservableForm;

  /**
   * What the application did to it, which the verb of a check must say. Set where the target is
   * declared, never read from its technique: a mail is an HTTP request to a mock, declared as a message.
   * Absent on an observable a project writes itself without one.
   */
  readonly semanticFamily?: SemanticFamily;

  /** The stored table it reads, when it is a declared table or a slice of one. */
  readonly storedTable?: StoredTable;

  mark(): Promise<M>;

  since(mark: M): Promise<D>;
}

/**
 * A table as a view reads it: the system that holds it, its name, and whether the view reads only a slice of it
 * (`where`). A write a phrase asserts through the whole table is then known to cover its slices.
 */
export interface StoredTable {
  readonly database: string;
  /** The database instance of the infra the table lives in. */
  readonly instance: string;
  readonly table: string;
  readonly sliced: boolean;
}

/** `journal`: appended to, the delta is an interval. `state`: only the present, the delta is a comparison. */
export type ObservableForm = 'journal' | 'state';

/**
 * What a check reads in a target: what the application stored, a call an external API received, a message it
 * sent, what the screen showed during the act, a state that holds now.
 */
export type SemanticFamily = 'stored' | 'call' | 'message' | 'shown' | 'state';

/** An observable whose family is known to the type, so that a check of another family does not compile. */
export type ObservedAs<F extends SemanticFamily, M, D> = Observable<M, D> & { readonly semanticFamily: F };

export interface Occurred<R, D> {
  readonly result: R;
  readonly delta: D;
}

/** The delta is computed even when `run` throws: what a failed run left behind is what an error scenario observes. */
export async function during<M, D, R>(
  system: Observable<M, D>,
  run: () => R | Promise<R>,
): Promise<Occurred<R, D>> {
  const mark = await system.mark();

  try {
    const result = await run();
    return { result, delta: await system.since(mark) };
  } catch (error) {
    (error as { delta?: D }).delta = await system.since(mark);
    throw error;
  }
}

/**
 * `reset` is written by the project, never guessed: the library cannot tell scenario residue from permanent setting in
 * a database. It only guarantees to call it before each scenario on every system the suite declares.
 */
export interface System {
  readonly name: string;
  reset?(): void | Promise<void>;
}

/**
 * `backend:name`, or `name` alone. The backend is a declaration-time input baked into the names,
 * never a runtime property, so the run and the analysis meet on the same key. The analysis (`cucumber`) keeps a mirror,
 * the package boundary forbidding it to import this runtime.
 */
export function systemKey(system: { readonly name: string; readonly backend?: string }): string {
  return system.backend === undefined ? system.name : `${system.backend}:${system.name}`;
}
