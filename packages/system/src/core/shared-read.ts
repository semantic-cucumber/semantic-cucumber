/**
 * Reads shared by the observers of one read turn: the three facets of a table, two derivations of a
 * journal, make one query — not three at three slightly different moments.
 *
 * A read turn ends at the next turn of the event loop, and when the library opens the next one (it
 * does so before each step). The second bound is the one that counts for an engine whose driver
 * answers without ever yielding to the event loop (`node:sqlite`): without it, a mark taken before
 * a `Given` was handed to the `When` that followed, and the act was measured from the wrong point.
 */
let currentReadTurn = 0;

/** Opens a new read turn: no read shared so far is handed out again. Called by the library before each step. */
export function nextReadTurn(): void {
  currentReadTurn += 1;
}

interface Shared<T> {
  readonly readTurn: number;
  readonly value: Promise<T>;
}

/** One read, shared within a read turn. */
export class SharedRead<T> {
  private shared?: Shared<T>;

  read(perform: () => T | Promise<T>): Promise<T> {
    if (this.shared !== undefined && this.shared.readTurn === currentReadTurn) return this.shared.value;
    const entry: Shared<T> = { readTurn: currentReadTurn, value: release(Promise.resolve(perform()), () => this.forget(entry)) };
    this.shared = entry;
    return entry.value;
  }

  private forget(entry: Shared<T>): void {
    if (this.shared === entry) this.shared = undefined;
  }
}

/** One read per key — a delta per mark —, each shared within a read turn. */
export class SharedReads<K extends object, T> {
  private readonly shared = new WeakMap<K, Shared<T>>();

  read(key: K, perform: () => T | Promise<T>): Promise<T> {
    const known = this.shared.get(key);
    if (known !== undefined && known.readTurn === currentReadTurn) return known.value;
    const entry: Shared<T> = {
      readTurn: currentReadTurn,
      value: release(Promise.resolve(perform()), () => {
        if (this.shared.get(key) === entry) this.shared.delete(key);
      }),
    };
    this.shared.set(key, entry);
    return entry.value;
  }
}

// Released at the next turn of the event loop: a `Then` that waits for an effect reads again.
function release<T>(value: Promise<T>, forget: () => void): Promise<T> {
  return value.finally(() => {
    setTimeout(forget, 0);
  });
}
