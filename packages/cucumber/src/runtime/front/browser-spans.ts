export interface SpanWatcher {
  spanStarts(): Promise<void>;
  spanEnds(): Promise<void>;
}

/**
 * A stretch of a front act the library knows from its own gestures: a page opening, the actor's sign-in on its way. Calls seen
 * there are only said to have been seen there: a page goes on calling after the gesture returned. A span opened inside
 * the same span, an opening that opens another page on its way, stays one.
 */
export class BrowserSpan {
  private watchers: readonly SpanWatcher[] = [];
  private depth = 0;

  watched<W extends SpanWatcher>(watcher: W): W {
    this.watchers = [...this.watchers, watcher];
    return watcher;
  }

  async during<T>(span: () => Promise<T>): Promise<T> {
    if (this.depth === 0) for (const watcher of this.watchers) await watcher.spanStarts();
    this.depth += 1;
    try {
      return await span();
    } finally {
      this.depth -= 1;
      if (this.depth === 0) for (const watcher of this.watchers) await watcher.spanEnds();
    }
  }
}

export const pageLoading = new BrowserSpan();

