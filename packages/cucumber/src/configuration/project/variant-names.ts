/**
 * A variant is an ordinary Cucumber scenario whose name carries the way it plays — the runner
 * writes that name, the step reads it, the report groups by it. The name is the only channel:
 * the runner, the steps and the report may not share a module instance.
 */
export const VARIANT_MARK = ' · via ';

/** The name of the variant of `scenario` that plays `way`. */
export function variantName(scenario: string, way: string): string {
  return `${scenario}${VARIANT_MARK}${way}`;
}

/** The scenario a name belongs to, and the way it plays when it is a variant. */
export function parseVariantName(name: string): { readonly scenario: string; readonly way?: string } {
  const at = name.lastIndexOf(VARIANT_MARK);
  if (at === -1) return { scenario: name };
  return { scenario: name.slice(0, at), way: name.slice(at + VARIANT_MARK.length) };
}

/** The ways of doing a gap showed in, as a scenario's name is followed by them: `(via the Cart tab)`. A default way without a name is left out. */
export function inTheseWays(ways: readonly string[]): string | undefined {
  const named = ways.filter((way) => way !== '');
  return named.length === 0 ? undefined : `(${named.map((way) => `via ${way}`).join(', ')})`;
}

/** A scenario or a name, followed by the ways of doing a gap showed in when it did not show in all of them. */
export function withWays(label: string, ways: readonly string[] | undefined): string {
  const said = ways === undefined ? undefined : inTheseWays(ways);
  return said === undefined ? label : `${label} ${said}`;
}
