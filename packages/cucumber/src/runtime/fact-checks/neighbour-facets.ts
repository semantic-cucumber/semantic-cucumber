import { describeDelta, hasMoved, isComposite } from '@semantic-cucumber/system/internal';
import type { AnyObservable, ScenarioObservation } from '../observation/observation';

/** Another facet of the same table, and what it saw during the group. */
export interface MovedNeighbour {
  readonly name: string;
  readonly delta: unknown;
}

/** The leaves of a composite's delta that moved, the one named left out: what a facet's neighbours saw. */
export function movedLeavesBesides(delta: unknown, name: string): MovedNeighbour[] {
  if (!isComposite(delta)) return [];
  return Object.entries(delta.byLeaf)
    .filter(([leaf, part]) => leaf !== name && hasMoved(part))
    .map(([leaf, part]) => ({ name: leaf, delta: part }));
}

/**
 * A failing facet phrase, told what the other facets of its table saw. The phrase still fails:
 * nothing is requalified, the message only shows where the expected rows went.
 */
export function explainingNeighbours(
  code: (...args: unknown[]) => unknown,
  system: AnyObservable,
  observation: () => ScenarioObservation,
): (...args: unknown[]) => unknown {
  const wrapper = async function (this: unknown, ...args: unknown[]): Promise<unknown> {
    try {
      return await code.apply(this, args);
    } catch (error) {
      throw withNeighbours(error, system.name, await neighboursOf(system, observation));
    }
  };
  Object.defineProperty(wrapper, 'length', { value: code.length });
  return wrapper;
}

/** An explanation never replaces the failure it explains: reading the neighbours may fail on its own. */
async function neighboursOf(system: AnyObservable, observation: () => ScenarioObservation): Promise<readonly MovedNeighbour[]> {
  try {
    return await observation().movedNeighbours(system);
  } catch {
    return [];
  }
}

export function withNeighbours(error: unknown, facet: string, neighbours: readonly MovedNeighbour[]): unknown {
  if (!(error instanceof Error) || neighbours.length === 0) return error;

  const moved = neighbours.map((neighbour) => `  ${neighbour.name}: ${describeDelta(neighbour.delta)}`);
  const neighbourMoved = (genre: string) => neighbours.some((neighbour) => facetOf(neighbour.name) === genre);
  const sameKey =
    facetOf(facet) !== 'updated' && neighbourMoved('updated')
      ? ['A key present before and after the act is the same row: deleting then inserting it reads as an update, not as a creation or a removal.']
      : [];
  const createdOnTheWay =
    facetOf(facet) === 'updated' && neighbourMoved('created')
      ? ['A row absent before the When and present after it reads as a creation, even if the service updated it on the way: only the table before and after the When is compared.']
      : [];
  error.message = [error.message, 'In the same table, during this When:', ...moved, ...sameKey, ...createdOnTheWay].join('\n');
  return error;
}

function facetOf(name: string): string {
  return name.slice(name.lastIndexOf('.') + 1);
}
