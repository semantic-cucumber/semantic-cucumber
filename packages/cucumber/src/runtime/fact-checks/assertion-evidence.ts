import { dataOf } from '../observed-values/read-only-view';

/**
 * Which observed rows an assertion retained, keyed by the collection the step read.
 *
 * An assertion only throws or passes; the replay wants to show the row that made it pass. Keying by the identity of
 * what was read lets an assertion report it with no link to the system that produced it: the step that read it looks
 * it up afterwards.
 */
class AssertionEvidence {
  private readonly matched = new WeakMap<object, readonly unknown[]>();

  // The step read the data, and its callback was handed a view of it: the evidence is filed under the data, where the
  // step looks for it.
  report(observed: unknown, rows: readonly unknown[]): void {
    const read = dataOf(observed);
    if (typeof read === 'object' && read !== null) this.matched.set(read, dataOf(rows).map((row) => dataOf(row)));
  }

  /** The rows retained from this collection, or undefined when no assertion said which. */
  matchedIn(observed: unknown): readonly unknown[] | undefined {
    const read = dataOf(observed);
    return typeof read === 'object' && read !== null ? this.matched.get(read) : undefined;
  }
}

export const assertionEvidence = new AssertionEvidence();
