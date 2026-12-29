
import type { Adapters } from '@semantic-cucumber/system/adapters';

/** One system a step read, and what it saw — the last read wins, which is the one a `within` passed on. */
export interface StepRead {
  readonly system: unknown;
  readonly result?: unknown;
}

/** The systems read by the step running now: a Then that read nothing on screen is no replay stop. */
export class StepReads {
  private readonly reads = new Map<unknown, StepRead>();

  begin(): void {
    this.reads.clear();
  }

  record(system: unknown, result?: unknown): void {
    this.reads.set(system, { system, ...(result !== undefined ? { result } : {}) });
  }

  take(): readonly StepRead[] {
    const taken = [...this.reads.values()];
    this.reads.clear();
    return taken;
  }
}

/** What an outcome keyframe must show: whether the step read the screen, and what to mark. */
export interface OutcomePlan {
  readonly onScreen: boolean;
  readonly highlights: readonly Adapters.OutcomeHighlight[];
}

/**
 * Turns a step's reads into its keyframe plan. A DOM observable says so by its `screen` (duck-typed,
 * like `capture()`); an API, a bus or the storage has none and asks for no keyframe. The rows an
 * assertion retained narrow the highlight to them; without, the whole projection is marked.
 */
export function outcomePlan(reads: readonly StepRead[], matchedIn: (observed: unknown) => readonly unknown[] | undefined): OutcomePlan {
  let onScreen = false;
  const highlights: Adapters.OutcomeHighlight[] = [];
  for (const read of reads) {
    const screen = (read.system as { screen?: { projection?: Adapters.DomProjection } } | null)?.screen;
    if (screen === undefined) continue;
    onScreen = true;
    if (screen.projection === undefined) continue;
    const items = read.result === undefined ? undefined : matchedIn(read.result);
    highlights.push({ projection: screen.projection, ...(items !== undefined ? { items } : {}) });
  }
  return { onScreen, highlights };
}
