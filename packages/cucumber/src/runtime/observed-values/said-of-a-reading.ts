import { dataOf } from './read-only-view';

/**
 * What the checks of a step said of what it read, keyed by that reading.
 *
 * A check only throws or passes: keyed by the identity of what was read, it says something with no link to the system
 * that produced it, and the step that delivered the reading looks it up afterwards. A callback is handed a view of the
 * reading: both sides key by its data, where the step looks.
 */
export class SaidOfAReading<Said> {
  private readonly said = new WeakMap<object, Said>();

  report(reading: unknown, said: Said): void {
    const key = keyOf(reading);
    if (key !== undefined) this.said.set(key, said);
  }

  of(reading: unknown): Said | undefined {
    const key = keyOf(reading);
    return key === undefined ? undefined : this.said.get(key);
  }

  /** Taken once: a step reading the same delta afterwards says what it read itself. */
  takenFrom(reading: unknown): Said | undefined {
    const key = keyOf(reading);
    if (key === undefined) return undefined;
    const said = this.said.get(key);
    this.said.delete(key);
    return said;
  }
}

function keyOf(reading: unknown): object | undefined {
  const data = dataOf(reading);
  return typeof data === 'object' && data !== null ? data : undefined;
}
