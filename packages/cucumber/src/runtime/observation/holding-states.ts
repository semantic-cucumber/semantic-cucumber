import { descendantsOf } from '@semantic-cucumber/system/internal';
import type { AnyObservable } from './observation';

/**
 * The declared states holding a facet the scenario names. Watched whole, a state reports the facets
 * no phrase read: watching the named facet alone, a write on another facet of the table went unseen.
 */
export function statesHolding(named: readonly AnyObservable[], declared: readonly AnyObservable[]): AnyObservable[] {
  const namedSystems = new Set(named);
  return declared.filter(
    (state) => !namedSystems.has(state) && descendantsOf(state).some((facet) => namedSystems.has(facet)),
  );
}
