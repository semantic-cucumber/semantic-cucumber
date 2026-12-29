// A view's table facet (`view.tables.orders.created`) is the deepest a phrase names.
const HOLDING_DEPTH = 4;

export function ownerOf<View extends { readonly name: string }>(observable: unknown, views: readonly View[]): View | undefined {
  const holders = views.filter((view) => reaches(view, observable, HOLDING_DEPTH));
  const name = (observable as { name?: unknown }).name;
  const namedAfter = holders.filter((view) => typeof name === 'string' && isNameWithin(name, view.name));
  return namedAfter.sort((one, other) => other.name.length - one.name.length)[0] ?? holders[0];
}

/** The values an object holds in its own data properties — accessors left uncalled. */
export function dataValuesOf(value: unknown): unknown[] {
  if (typeof value !== 'object' || value === null) return [];
  return Object.values(Object.getOwnPropertyDescriptors(value))
    .filter((descriptor) => descriptor.get === undefined)
    .map((descriptor) => descriptor.value as unknown);
}

function isNameWithin(name: string, system: string): boolean {
  return name === system || name.startsWith(`${system}.`) || name.startsWith(`${system}:`);
}

export function isHeldBy(system: unknown, observable: unknown): boolean {
  return reaches(system, observable, HOLDING_DEPTH);
}

function reaches(value: unknown, wanted: unknown, depth: number): boolean {
  if (value === wanted) return true;
  if (depth === 0 || typeof value !== 'object' || value === null) return false;
  const held = Array.isArray(value) ? value : dataValuesOf(value);
  return held.some((child) => reaches(child, wanted, depth - 1));
}
