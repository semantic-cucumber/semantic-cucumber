/**
 * The declared systems no phrase measures, under any of their names. Information, never a failure: a system may be
 * mere scenery, but it is the only chance to ask the question — a state nobody names stays invisible forever.
 */
export function unmeasuredSystemsOf(declared: ReadonlyMap<string, readonly string[]>, measured: ReadonlySet<string>): string[] {
  return [...declared]
    .filter(([, names]) => names.every((name) => !measuredUnder(name, measured)))
    .map(([key]) => key)
    .sort();
}

// A phrase reading a facet (`createdIn` measures `db:shop.orders.created`) measures its table: an exact name missed it.
function measuredUnder(name: string, measured: ReadonlySet<string>): boolean {
  if (measured.has(name)) return true;
  for (const measuredName of measured) if (measuredName.startsWith(`${name}.`)) return true;
  return false;
}
