import { isComposite } from '@semantic-cucumber/system/internal';
import type { AnyObservable } from '../observation';

export interface MarkedSystems {
  readonly marks: ReadonlyMap<AnyObservable, unknown>;
  readonly owner: ReadonlyMap<AnyObservable, AnyObservable>;
  readonly markOf: (system: AnyObservable) => unknown;
  readonly notMarked: (system: AnyObservable) => Error;
}

/** Its own delta, or its part in a composite's. */
export async function measuredSinceMark(system: AnyObservable, marked: MarkedSystems): Promise<unknown> {
  // `has`, not the value: a key the browser does not keep yet is marked undefined.
  if (marked.marks.has(system)) return system.since(marked.markOf(system));

  // The parent is read without being marked consulted: looking at a leaf is not looking at the whole, and the
  // findings must keep reporting the other leaves.
  const owner = marked.owner.get(system);
  if (owner === undefined) throw marked.notMarked(system);

  return partOf(owner, system.name, marked);
}

async function partOf(owner: AnyObservable, name: string, marked: MarkedSystems): Promise<unknown> {
  if (!marked.marks.has(owner)) {
    const grandParent = marked.owner.get(owner);
    if (grandParent === undefined) throw marked.notMarked(owner);

    const part = await partOf(grandParent, owner.name, marked);
    return isComposite(part) ? part.byLeaf[name] : undefined;
  }

  const delta = await owner.since(marked.marks.get(owner));
  return isComposite(delta) ? delta.byLeaf[name] : undefined;
}
