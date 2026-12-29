import type { Observable, ObservableForm, SemanticFamily } from './system';
import { leavesOf } from './composite';
import { keepingMovedParts } from './moved-parts';
import { SharedRead, SharedReads } from './shared-read';
import { BUILT_BY_SEMANTIC_CUCUMBER } from './built-by-library';

/**
 * Decodes, never judges: built at module load, a derived slice has no access to the sentence's parameters, which keeps
 * the assertion out of the view.
 *
 * ```ts
 * readonly shippedOrders = derived(orderEvents, 'shippedOrders',
 *   (events) => events
 *     .filter((e) => e.event === 'OrderShipped')
 *     .map((e) => payloadOf(e).order));
 * ```
 *
 * It takes no mark of its own: two slices derived from one journal read it once per event-loop turn. The projection
 * applies on read, never frozen, so `within` can replay a sentence and measure again from the same point.
 */
export function derived<M, D, P, S extends Observable<M, D> = Observable<M, D>>(
  source: S & Observable<M, D>,
  label: string,
  project: (delta: D) => P,
): Observable<M, P> & FamilyOfSource<S> {
  const slice: Observable<M, P> = {
    [BUILT_BY_SEMANTIC_CUCUMBER]: source[BUILT_BY_SEMANTIC_CUCUMBER],
    name: `${source.name}.${label}`,
    // A derived slice does not change what observing costs, only what is read.
    form: source.form satisfies ObservableForm,
    mark: () => markOnce(source),
    since: async (mark: M) => {
      const delta = await deltaOnce(source, mark);
      return keepingMovedParts(delta, project(delta));
    },
  };
  // What it reads stays what the source is: a projection of stored rows is still stored.
  if (source.semanticFamily !== undefined) Object.assign(slice, { semanticFamily: source.semanticFamily });
  // Behind a symbol: a walk over a view's properties must not take the source for a second observable.
  Object.defineProperty(slice, SOURCE, { value: source, enumerable: false });
  return slice as Observable<M, P> & FamilyOfSource<S>;
}

/** The family of the source, when its type knows it: a check on the derived slice compiles as on the source. */
type FamilyOfSource<S> = S extends { readonly semanticFamily: infer F extends SemanticFamily } ? { readonly semanticFamily: F } : unknown;

const SOURCE = Symbol.for('semantic-cucumber.derived-source');

/** What a derived slice reads: measuring the slice measures it. */
export function sourceOf(observable: Observable<unknown, unknown>): Observable<unknown, unknown> | undefined {
  return (observable as { [SOURCE]?: Observable<unknown, unknown> })[SOURCE];
}

type Watched = (observable: Observable<unknown, unknown>) => boolean;

/** A slice whose source is already watched moves when that source does: its movement is that source's. */
export function readsWatchedSource(slice: Observable<unknown, unknown>, isWatched: Watched): boolean {
  for (let source = sourceOf(slice); source !== undefined; source = sourceOf(source)) {
    if (isWholeWatched(source, isWatched)) return true;
  }
  return false;
}

/**
 * Journals read together are watched one by one, never as the whole a slice is derived from. All of them, or the
 * slice stays on its own: the movement of a part nobody watches would be told nowhere.
 */
function isWholeWatched(observable: Observable<unknown, unknown>, isWatched: Watched): boolean {
  if (isWatched(observable)) return true;
  const parts = leavesOf(observable);
  return parts.length > 0 && parts.every((part) => isWholeWatched(part, isWatched));
}

/** Without it, three slices derived from a table would make three queries at three instants. */
interface SharedSourceReads {
  readonly mark: SharedRead<unknown>;
  readonly deltas: SharedReads<object, unknown>;
}

const sharedReadsBySource = new WeakMap<object, SharedSourceReads>();

function sharedReadsOf(source: object): SharedSourceReads {
  const known = sharedReadsBySource.get(source);
  if (known !== undefined) return known;

  const fresh: SharedSourceReads = { mark: new SharedRead(), deltas: new SharedReads() };
  sharedReadsBySource.set(source, fresh);
  return fresh;
}

function markOnce<M>(source: Observable<M, unknown>): Promise<M> {
  return sharedReadsOf(source).mark.read(() => source.mark()) as Promise<M>;
}

function deltaOnce<M, D>(source: Observable<M, D>, mark: M): Promise<D> {
  // A mark that is not an object cannot be a key: reading again stays correct, only the saving is lost.
  if (typeof mark !== 'object' || mark === null) return Promise.resolve(source.since(mark));

  return sharedReadsOf(source).deltas.read(mark, () => source.since(mark)) as Promise<D>;
}
