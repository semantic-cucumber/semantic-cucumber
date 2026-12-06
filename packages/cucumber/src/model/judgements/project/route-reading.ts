import type { HttpRoute } from '../../../analysis/declarations/actions';

export interface HttpRoutesInput {
  readonly routes: readonly HttpRoute[];
  readonly exclude?: readonly string[];
  /** `domainTags` of `semantic-cucumber.json`: the tags of a domain whose name is not theirs. */
  readonly domainTags?: Readonly<Record<string, readonly string[]>>;
}

/** What reading the routes gave: the inventory read, or the answer that none was looked for, a front serving none. */
export type RouteReading = HttpRoutesInput | { readonly unsought: true };

export function inventoryOf(reading: RouteReading | undefined): HttpRoutesInput | undefined {
  return reading === undefined || 'unsought' in reading ? undefined : reading;
}

/** Kept by the model: the home asks no route of a project that sought none, as the console asked none. */
export function unsoughtRoutesOf(reading: RouteReading | undefined): { readonly routesUnsought?: true } {
  return reading !== undefined && 'unsought' in reading ? { routesUnsought: true } : {};
}
