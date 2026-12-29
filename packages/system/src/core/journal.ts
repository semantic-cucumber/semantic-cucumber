import type { Observable, ObservableForm, SemanticFamily } from './system';
import { BUILT_BY_SEMANTIC_CUCUMBER } from './built-by-library';

const SENT = Symbol.for('@semantic-cucumber/journal-sent');

/**
 * The entries of a delta as they were sent, when the view decodes them for its phrases: the report compares services by
 * what crossed the wire, never by what a corpus chose to read of it.
 */
export function sentOf(delta: unknown): readonly unknown[] | undefined {
  return Array.isArray(delta) ? ((delta as unknown as Record<symbol, unknown>)[SENT] as readonly unknown[] | undefined) : undefined;
}

/** A count of entries is enough, since a journal is never rewritten. */
export interface JournalMark {
  readonly at: number;
  /** For a journal read across several sources, the count of each: their histories do not grow together. */
  readonly bySource?: Readonly<Record<string, number>>;
}

/**
 * Append-only, so the delta is free and exact. State systems instead need a query only the business view knows (see
 * `StateObservable`).
 */
export abstract class JournalObservable<E> implements Observable<JournalMark, E[]> {
  abstract readonly name: string;

  readonly [BUILT_BY_SEMANTIC_CUCUMBER] = true as const;

  /** A counter is cheap enough to be always watched. */
  readonly form: ObservableForm = 'journal';

  /** Given by each kind of journal: a topic carries messages, an operation calls, a page journal what was shown. */
  declare readonly semanticFamily?: SemanticFamily;

  /** In write order. */
  protected abstract entries(): readonly E[] | Promise<readonly E[]>;

  /** The same entries as they were sent, for a journal whose view decodes them; in the order of `entries`. */
  protected sentEntries(): readonly unknown[] | undefined {
    return undefined;
  }

  async mark(): Promise<JournalMark> {
    return { at: (await this.entries()).length };
  }

  async since(mark: JournalMark): Promise<E[]> {
    const all = await this.entries();

    // Cleared since the mark, typically a reset between scenarios fired at the wrong time: returning the end of the
    // array would give a plausible and wrong delta.
    if (all.length < mark.at) throw rewoundJournal(this.name, mark.at, all.length);

    const delta = all.slice(mark.at);
    const sent = this.sentEntries();
    // Not enumerable: the phrase's callback and its assertions see the decoded entries alone.
    if (sent !== undefined) Object.defineProperty(delta, SENT, { value: sent.slice(mark.at) });
    return delta;
  }
}

export function rewoundJournal(name: string, expected: number, found: number): Error {
  return new Error(
    `The journal "${name}" had ${expected} entries at the mark and now has only ${found}. ` +
      'It was cleared during the observation: the measured delta would prove nothing.',
  );
}
