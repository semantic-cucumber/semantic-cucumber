import { dataOf } from '../observed-values/read-only-view';
import { SaidOfAReading } from '../observed-values/said-of-a-reading';

/** Which observed rows an assertion retained: the replay shows the row that made it pass. */
class AssertionEvidence {
  private readonly matched = new SaidOfAReading<readonly unknown[]>();

  report(observed: unknown, rows: readonly unknown[]): void {
    this.matched.report(observed, dataOf(rows).map((row) => dataOf(row)));
  }

  /** The rows retained from this collection, or undefined when no assertion said which. */
  matchedIn(observed: unknown): readonly unknown[] | undefined {
    return this.matched.of(observed);
  }
}

export const assertionEvidence = new AssertionEvidence();
