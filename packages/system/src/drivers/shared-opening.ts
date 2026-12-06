/**
 * One opening for every caller at the same time, kept once it succeeded and forgotten once it failed, so the next
 * caller opens again instead of being handed the old failure.
 */
export class SharedOpening<T> {
  private pending: Promise<T> | null = null;

  constructor(private readonly open: () => Promise<T>) {}

  get(): Promise<T> {
    if (this.pending !== null) return this.pending;
    const opening = this.open().catch((error: unknown) => {
      if (this.pending === opening) this.pending = null;
      throw error;
    });
    this.pending = opening;
    return opening;
  }

  /** The opening under way or done, if any, left for the caller to close; the next `get` opens again. */
  take(): Promise<T> | null {
    const pending = this.pending;
    this.pending = null;
    return pending;
  }
}
