import type { StubDefinition } from './external-api.driver';

/**
 * Holds a stub in the order both drivers answer in, and returns it as it is to be served. A touch up with nothing under
 * its name yet ranks one below: it touches the base and cancels none of the mocks already there, on any route.
 */
export function heldByRank(held: Map<string, StubDefinition>, stub: StubDefinition): StubDefinition {
  const previous = held.get(stub.name);
  if (!stub.keepsPlace) held.delete(stub.name);
  const ranked = stub.keepsPlace ? { ...stub, priority: previous === undefined ? (stub.priority ?? 1) + 1 : (previous.priority ?? 1) } : stub;
  held.set(stub.name, ranked);
  return ranked;
}
