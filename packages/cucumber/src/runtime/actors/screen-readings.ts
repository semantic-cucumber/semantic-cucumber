import type { BrowserDriver } from '@semantic-cucumber/system/internal';
import type { Adapters } from '@semantic-cucumber/system/adapters';
import { severalOnScreen } from '../front/elements/one-on-screen';

/** How long a reading of the screen is done again, and how often: the time a rendering takes to settle. */
export interface ReadingPace {
  readonly waitMs: number;
  readonly pollMs: number;
}

// Well under Cucumber's 5 s step timeout, so that a missing tab or several targets are told before the step is killed.
export const SETTLING: ReadingPace = { waitMs: 2_000, pollMs: 100 };

/** Reads until the reading settles, or the wait runs out: the last reading, settled or not. */
export async function readUntil<T>(read: () => Promise<T>, settled: (value: T) => boolean, pace: ReadingPace = SETTLING): Promise<T> {
  const deadline = Date.now() + pace.waitMs;
  for (;;) {
    const value = await read();
    if (settled(value) || Date.now() >= deadline) return value;
    await new Promise((resolve) => setTimeout(resolve, pace.pollMs));
  }
}

/**
 * Before a gesture: its locator must find one element on screen, else the step says how many it found. A list
 * rendered again shows its old and new rows a moment, so several elements are read again until the wait runs out.
 * Nothing found is left to the gesture, which waits for its element as it always did.
 */
export async function awaitSingleTarget(driver: BrowserDriver, locator: Adapters.SerializedLocator, pace: ReadingPace = SETTLING): Promise<void> {
  const found = await readUntil(() => driver.visibleMatches(locator), (count) => count === undefined || count <= 1, pace);
  if (found !== undefined && found > 1) throw severalOnScreen(locator, found);
}
