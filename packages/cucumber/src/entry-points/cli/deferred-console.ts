import type { Console } from './console';

/**
 * A console that keeps its lines for later. What a run concludes — its summary, its model, the reason it stopped —
 * is known before the environment is torn down, but must be read after it: the last lines are the
 * verdict, not the teardown.
 */
export class DeferredConsole implements Console {
  private readonly kept: { readonly stream: keyof Console; readonly line: string }[] = [];

  readonly out = (line: string): void => {
    this.kept.push({ stream: 'out', line });
  };

  readonly err = (line: string): void => {
    this.kept.push({ stream: 'err', line });
  };

  replayOn(console: Console): void {
    for (const { stream, line } of this.kept) console[stream](line);
  }
}
