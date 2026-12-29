import { descendantsOf, entryIdentityOf, keepingMovedParts, sourceOf } from '@semantic-cucumber/system/internal';
import type { EntriesRead } from '../../fact-checks/entries-read';
import type { AnyObservable } from '../observation';

const WHOLE = 'whole';

/** A system consulted that no phrase told the entries of was read whole: nothing says which entries it skipped. */
export class PhraseReadings {
  private readonly consulted = new Set<AnyObservable>();
  private readonly entries = new Map<AnyObservable, ReadonlySet<string> | typeof WHOLE>();

  /**
   * Every name a phrase consulted this scenario — the table AND its facets. A sentinel is a table, a phrase asserts a
   * facet: kept for the whole scenario so a facet asserted in any arc covers its table's write, where `consulted` and
   * `entries` hold for one group.
   */
  private readonly consultedNames = new Set<string>();

  /**
   * Consults the descendants too: otherwise a `Then` asserting the whole (« inventory is never called ») would leave each
   * leaf reported one by one, for an effect the phrase had just measured.
   */
  consult(system: AnyObservable): void {
    for (const part of [system, ...descendantsOf(system)]) {
      this.consulted.add(part);
      this.consultedNames.add(part.name);
    }
    // A derived slice is its source decoded: reading it measures the source.
    const source = sourceOf(system);
    if (source !== undefined) this.consult(source);
  }

  /** What phrases read add up: an entry one phrase read is read, whatever another one read. */
  noteEntries(system: AnyObservable, delivered: unknown, read: EntriesRead): void {
    if (Array.isArray(delivered)) this.addEntriesRead(system, delivered, read === 'all' ? delivered : read);
    else if (read !== 'all' && read.length === 0) for (const part of [system, ...descendantsOf(system)]) this.addEntriesRead(part, [], []);
    else return this.readWhole(system);
    // A derived slice is its source decoded, and an entry of the slice names no entry of the source.
    const source = sourceOf(system);
    if (source !== undefined) this.readWhole(source);
  }

  readOf(system: AnyObservable, delivered: unknown): unknown {
    const known = this.entries.get(system);
    if (known === undefined || known === WHOLE) return delivered;
    if (!Array.isArray(delivered)) return known.size === 0 ? [] : delivered;
    return keepingMovedParts(delivered, entriesKept(delivered, (entry, index) => known.has(identityOf(system, entry, index))));
  }

  unreadOf(system: AnyObservable, delta: unknown): unknown {
    if (!this.consulted.has(system)) return delta;
    const known = this.entries.get(system);
    if (known === undefined || known === WHOLE) return undefined;
    if (!Array.isArray(delta)) return known.size === 0 ? delta : undefined;
    const unread = entriesKept(delta, (entry, index) => !known.has(identityOf(system, entry, index)));
    return unread.length === 0 ? undefined : keepingMovedParts(delta, unread);
  }

  wasConsulted(name: string): boolean {
    return this.consultedNames.has(name);
  }

  consultedItOrAFacet(name: string): boolean {
    const facet = `${name}.`;
    for (const consulted of this.consultedNames) {
      if (consulted === name || consulted.startsWith(facet)) return true;
    }
    return false;
  }

  closeGroup(): void {
    this.consulted.clear();
    this.entries.clear();
  }

  forget(): void {
    this.closeGroup();
    this.consultedNames.clear();
  }

  // Like consulting, reading a whole reads its parts: a leaf another phrase read in part is still read whole.
  private readWhole(system: AnyObservable): void {
    for (const part of [system, ...descendantsOf(system)]) this.entries.set(part, WHOLE);
    const source = sourceOf(system);
    if (source !== undefined) this.readWhole(source);
  }

  private addEntriesRead(system: AnyObservable, delivered: readonly unknown[], stoodOn: readonly unknown[]): void {
    const known = this.entries.get(system);
    if (known === WHOLE) return;
    const identities = new Set(known);
    for (const entry of stoodOn) identities.add(identityOf(system, entry, delivered.indexOf(entry)));
    this.entries.set(system, identities);
  }
}

/** A journal only grows, so the place of an entry since the mark names it from one reading to the next. */
function identityOf(system: AnyObservable, entry: unknown, index: number): string {
  return entryIdentityOf(system)?.(entry) ?? (system.form === 'journal' ? `#${index}` : JSON.stringify(entry));
}

// A list measured may carry what it is beside its entries (the occurrences gone from a screen, for one): kept on the part.
function entriesKept(list: readonly unknown[], keep: (entry: unknown, index: number) => boolean): readonly unknown[] {
  const kept = list.filter(keep);
  for (const mark of Object.getOwnPropertySymbols(list)) Object.defineProperty(kept, mark, Object.getOwnPropertyDescriptor(list, mark)!);
  return kept;
}
