/** What a locator says, whatever the order of its keys at any depth: two locators saying the same designate the same element. */
export function locatorIdentity(locator: object): string {
  const canonical = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(canonical);
    if (typeof value !== 'object' || value === null) return value;
    return Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([key, inner]) => [key, canonical(inner)]));
  };
  return JSON.stringify(canonical(locator));
}

export function sameLocator(a: object, b: object): boolean {
  return locatorIdentity(a) === locatorIdentity(b);
}

/**
 * A gesture's target as its list declares it: the row a scenario chose by what it shows is that scenario's data, and
 * every row holds the same action.
 */
export function withoutChosenRow<L extends object>(locator: L): L {
  const within = (locator as { readonly within?: object }).within;
  if (within === undefined || !('has' in within)) return locator;
  return { ...locator, within: Object.fromEntries(Object.entries(within).filter(([key]) => key !== 'has')) };
}
