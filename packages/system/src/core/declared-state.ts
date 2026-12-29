import { withNamedParts, type CompositeDelta } from './composite';
import { withEntryIdentity } from './entry-identity';
import type { RowsDelta } from './row-diff';
import { ROW_IDENTITY, type StateObservable } from './state';
import type { Observable, SemanticFamily, StoredTable } from './system';
import { SharedRead, SharedReads } from './shared-read';
import { BUILT_BY_SEMANTIC_CUCUMBER } from './built-by-library';

/** A kind of change a declared state can be asserted on, each one a facet. */
export type ChangeGenre = keyof RowsDelta<unknown>;

const STORED: SemanticFamily = 'stored';

/**
 * A declared slice of state (a table, a key pattern): the **whole**, and its facets.
 *
 * The whole is given to a check like a facet — "nothing moves in the shipments" — and
 * `none()` covers every genre at once. The whole/part relation is **declared** (`leaves`), so the
 * observation takes one mark, asserting the whole covers its facets, and the unmeasured-effects
 * report only flags the facets nobody read.
 *
 * A literal, not a class: a class property declared without a value still exists at runtime, and
 * `'updated' in state` would be true where the facet has no meaning.
 */
export function declaredState<R>(
  name: string,
  sliceOf: () => StateObservable<R>,
  genres: readonly ChangeGenre[],
  storedTable?: StoredTable,
): Observable<readonly R[], CompositeDelta> & Record<string, unknown> {
  const slice = new DeclaredSlice(name, sliceOf);
  const facets: Record<string, Observable<unknown, unknown>> = {};
  for (const genre of genres) facets[genre] = slice.facet(genre, (delta) => delta[genre]) as never;

  return {
    [BUILT_BY_SEMANTIC_CUCUMBER]: true,
    name,
    form: 'state',
    semanticFamily: STORED,
    ...(storedTable === undefined ? {} : { storedTable }),
    mark: () => slice.mark(),
    since: (mark: readonly R[]) => slice.whole(mark, genres),
    leaves: Object.values(facets),
    // A getter: whether the source hashes cheaply needs the slice, which is only built on use —
    // never at import, before the drivers are injected.
    get fingerprint() {
      return slice.fingerprint;
    },
    ...facets,
  };
}

/**
 * One measure, three ways to read it: a mark per facet would be three queries at three instants. The read is shared
 * for one event-loop turn, as the WireMock journal is, so that thirty operations do not make thirty round trips.
 */
class DeclaredSlice<R> {
  private memoizedSlice?: StateObservable<R>;
  private readonly sharedMark = new SharedRead<readonly R[]>();
  private readonly sharedDeltas = new SharedReads<readonly R[], RowsDelta<R>>();

  constructor(
    readonly name: string,
    private readonly sliceOf: () => StateObservable<R>,
  ) {}

  /** Built on first read: `sliceOf()` resolves the driver and would throw at import, before injection. */
  private slice(): StateObservable<R> {
    return (this.memoizedSlice ??= this.sliceOf());
  }

  /** A getter: its presence depends on the lazily resolved slice, and freezing it would reopen the ordering constraint. */
  get fingerprint(): (() => Promise<string>) | undefined {
    const fingerprint = this.slice().fingerprint;
    return fingerprint === undefined ? undefined : () => fingerprint.call(this.slice());
  }

  /** Keyed by facet name: that is how the observation finds a leaf's part in the delta of its whole. */
  async whole(mark: readonly R[], genres: readonly ChangeGenre[]): Promise<CompositeDelta> {
    const delta = await this.delta(mark);
    const parts: Record<string, unknown> = {};

    for (const genre of genres) {
      parts[`${this.name}.${genre}`] = delta[genre];
    }

    return withNamedParts(parts, Object.fromEntries(genres.map((genre) => [genre, `${this.name}.${genre}`])));
  }

  facet<D>(genre: ChangeGenre, part: (delta: RowsDelta<R>) => D): Observable<readonly R[], D> {
    const facet: Observable<readonly R[], D> = {
      [BUILT_BY_SEMANTIC_CUCUMBER]: true,
      name: `${this.name}.${genre}`,
      form: 'state',
      semanticFamily: STORED,
      mark: () => this.mark(),
      since: async (mark: readonly R[]) => part(await this.delta(mark)),
    };
    // A row keeps its key when it changes again before the end of the act: read then modified, it is still the row read.
    return withEntryIdentity(facet, (entry) => this.slice()[ROW_IDENTITY](rowOf<R>(genre, entry)));
  }

  mark(): Promise<readonly R[]> {
    return this.sharedMark.read(() => this.slice().mark());
  }

  private delta(mark: readonly R[]): Promise<RowsDelta<R>> {
    return this.sharedDeltas.read(mark, () => this.slice().since(mark));
  }
}

function rowOf<R>(genre: ChangeGenre, entry: unknown): R {
  return genre === 'updated' ? (entry as RowsDelta<R>['updated'][number]).after : (entry as R);
}
