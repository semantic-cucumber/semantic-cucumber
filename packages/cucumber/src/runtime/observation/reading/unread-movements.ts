import type { CompositeDelta } from '@semantic-cucumber/system';
import { descendantsOf, hasMoved, isChannelNotObserved, isComposite, readsWatchedSource } from '@semantic-cucumber/system/internal';
import type { AnyObservable, Movement } from '../observation';
import type { PhraseReadings } from './phrase-readings';

const NOT_OBSERVED = Symbol('not observed');

/**
 * What the group moved that no phrase read. A composite reports only the leaves nobody looked at, and of a leaf a
 * phrase read only its entries nobody stood on: otherwise an effect asserted by the neighbouring phrase would be
 * reported unmeasured, a false accusation in a diagnostic only worth anything if it can be believed.
 */
export async function unreadMovements(marks: ReadonlyMap<AnyObservable, unknown>, readings: PhraseReadings, isWatched: (observable: AnyObservable) => boolean): Promise<Movement[]> {
  const found: Movement[] = [];
  for (const [system, mark] of marks) {
    // A read (a query whose answer the app consumes) is a dependency shown as input, never an effect. Still watched
    // so `none()` can assert it; without this skip, a GET also showed as « observed · not asserted » on the output.
    if (isRead(system)) continue;
    // A derived slice and its watched source are one movement: denouncing both named the same mail twice.
    if (readsWatchedSource(system, isWatched)) continue;

    const delta = await system.since(mark).catch((error: unknown) => {
      // A channel nobody listened to: a phrase that reads it fails on the cause, the silent effects leave it out.
      if (isChannelNotObserved(error)) return NOT_OBSERVED;
      throw error;
    });
    if (delta === NOT_OBSERVED) continue;

    const unread = isComposite(delta) ? unreadLeavesOf(system, delta, readings) : unreadWhole(system, delta, readings);
    if (unread !== undefined) found.push(unread);
  }
  return found;
}

function unreadLeavesOf(composite: AnyObservable, delta: CompositeDelta, readings: PhraseReadings): Movement | undefined {
  const byLeaf: Record<string, unknown> = {};
  for (const leaf of descendantsOf(composite)) {
    const unread = readings.unreadOf(leaf, delta.byLeaf[leaf.name]);
    // Moved: an empty leaf is the effect of nothing, and would drown the real finding.
    if (unread !== undefined && hasMoved(unread)) byLeaf[leaf.name] = unread;
  }
  const names = new Set(Object.keys(byLeaf));
  return names.size === 0 ? undefined : { system: restrict(composite, names), delta: { byLeaf } };
}

function unreadWhole(system: AnyObservable, delta: unknown, readings: PhraseReadings): Movement | undefined {
  const unread = readings.unreadOf(system, delta);
  return unread === undefined ? undefined : { system, delta: unread };
}

/**
 * A query (`kind: 'ResponseReceived'`), as opposed to an outbound command (`'RequestSent'`): a dependency, never a
 * silent effect. `kind` lives on `Query`/`Operation`, not on `Observable`, hence the widening.
 */
function isRead(system: AnyObservable): boolean {
  return (system as { readonly kind?: unknown }).kind === 'ResponseReceived';
}

function restrict(composite: AnyObservable, names: ReadonlySet<string>): AnyObservable {
  const restrictedTo = (composite as { restrictedTo?: (kept: ReadonlySet<string>) => AnyObservable }).restrictedTo;
  return typeof restrictedTo === 'function' ? restrictedTo.call(composite, names) : composite;
}
