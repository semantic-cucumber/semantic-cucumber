import { describe, expect, it } from 'vitest';
import { nextReadTurn, SharedRead, SharedReads } from '../../src/core/shared-read';
import { declaredState } from '../../src/core/declared-state';
import { StateObservable } from '../../src/core/state';

/** A state whose reads answer at once, without ever yielding to the event loop — node:sqlite's way. */
class SynchronousRows extends StateObservable<{ id: number }> {
  readonly name = 'sqlite:loans';
  readonly rowsNow: { id: number }[] = [];
  reads = 0;

  protected rows(): Promise<readonly { id: number }[]> {
    this.reads += 1;
    return Promise.resolve([...this.rowsNow]);
  }
}

describe('SharedRead', () => {
  it('shares one read between the callers of a read turn', async () => {
    let reads = 0;
    const shared = new SharedRead<number>();

    const [first, second] = await Promise.all([shared.read(() => ++reads), shared.read(() => ++reads)]);

    expect([first, second, reads]).toEqual([1, 1, 1]);
  });

  it('reads again once the library opens the next read turn, even within the same turn of the event loop', async () => {
    let reads = 0;
    const shared = new SharedRead<number>();

    await shared.read(() => ++reads);
    nextReadTurn();

    expect(await shared.read(() => ++reads)).toBe(2);
  });

  it('reads again at the next turn of the event loop, for a Then that waits for an effect', async () => {
    let reads = 0;
    const shared = new SharedRead<number>();

    await shared.read(() => ++reads);
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(await shared.read(() => ++reads)).toBe(2);
  });
});

describe('SharedReads', () => {
  it('shares a read per key within a read turn, and reads again in the next one', async () => {
    let reads = 0;
    const shared = new SharedReads<object, number>();
    const key = {};

    const first = await shared.read(key, () => ++reads);
    const again = await shared.read(key, () => ++reads);
    nextReadTurn();
    const next = await shared.read(key, () => ++reads);

    expect([first, again, next]).toEqual([1, 1, 2]);
  });
});

describe('a declared table on a synchronous engine', () => {
  // The regression: the mark of the When was the read the Given's step had taken before writing.
  it('measures the act from the state the act found, not from a read taken before the Given', async () => {
    const source = new SynchronousRows();
    const loans = declaredState('db:library.loans', () => source, ['created', 'removed', 'updated']);

    await loans.mark(); // the Given's step, before it writes
    source.rowsNow.push({ id: 1 }); // the Given writes
    nextReadTurn(); // the When's step begins
    const mark = await loans.mark();
    source.rowsNow.push({ id: 2 }); // the act writes
    nextReadTurn(); // the Then's step begins

    const created = await (loans['created'] as { since(mark: unknown): Promise<unknown> }).since(mark);
    expect(created).toEqual([{ id: 2 }]);
  });
});
