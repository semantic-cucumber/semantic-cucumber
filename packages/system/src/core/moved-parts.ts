import { isComposite } from './composite';
import { hasMoved } from './delta';

const movedPartsByProjection = new WeakMap<object, readonly string[]>();

/** The names of the innermost parts that carried something, where the delta, or what it was projected from, has parts. */
export function movedPartsOf(delta: unknown): readonly string[] | undefined {
  if (isComposite(delta)) {
    return Object.entries(delta.byLeaf)
      .filter(([, part]) => hasMoved(part))
      .flatMap(([name, part]) => movedPartsOf(part) ?? [name]);
  }
  return typeof delta === 'object' && delta !== null ? movedPartsByProjection.get(delta) : undefined;
}

// Kept beside the projection, never on it: what a step receives must stay exactly what the project's function returns.
export function keepingMovedParts<P>(sourceDelta: unknown, projected: P): P {
  const moved = movedPartsOf(sourceDelta);
  if (moved !== undefined && typeof projected === 'object' && projected !== null) {
    // A project may hand over one same object for two reads: only what both saw move is then certain.
    const known = movedPartsByProjection.get(projected);
    movedPartsByProjection.set(projected, known === undefined ? moved : moved.filter((part) => known.includes(part)));
  }
  return projected;
}
