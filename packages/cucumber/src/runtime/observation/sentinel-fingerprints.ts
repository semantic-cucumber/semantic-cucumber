import { createHash } from 'node:crypto';
import { KeptNow } from '@semantic-cucumber/system/internal';
import { isKeptByTheBrowser } from '../fact-checks/kept-by-the-browser';
import type { AnyObservable } from './observation';
import type { WatchCost } from './watch-cost';

export interface MovedSentinel {
  readonly sentinel: AnyObservable;
  readonly before: string;
  readonly after: string;
}

/**
 * The blind spot no phrase closes: a scenario that writes to a table and asserts nothing. Reading every declared table
 * each scenario would be a full scan, so only a cheap fingerprint is taken before and after the acts; a table that
 * changed and that no phrase covered is an untested write.
 */
export class SentinelFingerprints {
  private sentinels: readonly AnyObservable[] = [];
  private before = new Map<AnyObservable, string>();
  private after = new Map<AnyObservable, string>();
  private cost: WatchCost | undefined;

  meterWith(cost: WatchCost): void {
    this.cost = cost;
  }

  watch(sentinels: readonly AnyObservable[]): void {
    this.sentinels = sentinels;
  }

  /** Once, after the Given, before the acts. */
  async baseline(): Promise<void> {
    for (const sentinel of this.sentinels) this.before.set(sentinel, await this.fingerprint(sentinel));
  }

  /** At each `AfterStep`, the last wins: before any project `After` that resets the base and erases the trace. */
  async snapshot(): Promise<void> {
    if (this.before.size === 0) return;
    for (const sentinel of this.sentinels) this.after.set(sentinel, await this.fingerprint(sentinel));
  }

  /**
   * The library puts the actor's session in the browser at its first gesture, inside the When: that is the scenario's
   * setup, late. A state still as the act found it starts from what the write left; one the application already moved
   * keeps its baseline, its effect stays seen.
   */
  async excludeLibraryWrite(write: () => Promise<void>): Promise<void> {
    if (this.before.size === 0) return write();
    const untouched: AnyObservable[] = [];
    for (const sentinel of this.sentinels) if ((await this.fingerprint(sentinel)) === this.before.get(sentinel)) untouched.push(sentinel);
    await write();
    for (const sentinel of untouched) this.before.set(sentinel, await this.fingerprint(sentinel));
  }

  moved(): MovedSentinel[] {
    const moved: MovedSentinel[] = [];
    for (const sentinel of this.sentinels) {
      const before = this.before.get(sentinel);
      if (before === undefined) continue;
      const after = this.after.get(sentinel) ?? before;
      if (before !== after) moved.push({ sentinel, before, after });
    }
    return moved;
  }

  forget(): void {
    this.sentinels = [];
    this.before.clear();
    this.after.clear();
  }

  private fingerprint(sentinel: AnyObservable): Promise<string> {
    const read = (): Promise<string> => (fingerprintOf(sentinel) ?? (async () => ''))();
    return this.cost === undefined ? read() : this.cost.time(sentinel, read);
  }
}

/**
 * The change signal of a watched state, if it has one — bound to it. A declared table whose engine computes no
 * fingerprint is read in full and hashed here: slower, still right, as the docs promise. Any other state
 * without one (a page) stays unwatched: reading it at every step is no cheap watch.
 */
export function fingerprintOf(system: AnyObservable): (() => Promise<string>) | undefined {
  const fp = (system as { fingerprint?: () => Promise<string> }).fingerprint;
  if (typeof fp === 'function') return fp.bind(system);
  return system.storedTable === undefined ? undefined : () => rowsFingerprint(system);
}

/** `count:hash`, the shape the engines' fingerprints have, from the rows: their order does not move it. */
async function rowsFingerprint(system: AnyObservable): Promise<string> {
  const rows = await system.mark();
  // A driver may hand a long integer as a BigInt, which JSON.stringify refuses.
  const lines = (Array.isArray(rows) ? rows : []).map((row) => JSON.stringify(row, (_key, value: unknown) => (typeof value === 'bigint' ? value.toString() : value))).sort();
  return `${lines.length}:${createHash('sha1').update(lines.join('\n')).digest('hex')}`;
}

/**
 * What a moved sentinel can honestly say, with no diff to lean on.
 *
 * The fingerprint leads with the row count, so before/after gives the net change
 * — a removal then reads « N fewer » instead of the misleading « 0 entries »
 * of an emptied slice. The current rows are read only for a net addition, where
 * they hold the effect; never for a removal, whose current rows are the survivors
 * and not what was removed — reading them would cost a scan and show the wrong thing. What the browser keeps under
 * one name has no rows: it says what it keeps now.
 */
export async function holeDeltaOf(sentinel: AnyObservable, before: string, after: string): Promise<unknown> {
  if (isKeptByTheBrowser(sentinel)) return new KeptNow(await sentinel.read());
  const countBefore = countOf(before);
  const countAfter = countOf(after);
  if (countBefore === undefined || countAfter === undefined) return sentinel.mark();

  const countChange = countAfter - countBefore;
  const rows = countChange >= 0 ? await sentinel.mark() : [];
  return { countChange, rows };
}

/**
 * The row count a fingerprint leads with — `count:hash`, as the MySQL sentinel emits.
 * Undefined when a source formats it otherwise, so the caller falls back to the rows.
 */
function countOf(fingerprint: string): number | undefined {
  const n = Number(fingerprint.split(':')[0]);
  return Number.isFinite(n) ? n : undefined;
}
