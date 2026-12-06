export function payloadKeyMatches(paySystem: string, key: string): boolean {
  return paySystem === key || paySystem.startsWith(`${key}:`) || paySystem.startsWith(`${key} → `) || paySystem.startsWith(`${key} / `);
}

export function namesSystem(keys: readonly string[], system: string, key: string | undefined): boolean {
  return keys.some((named) => named === key || named === system || namesUnderItsFamily(named, system) || (key !== undefined && key !== '' && payloadKeyMatches(key, named)));
}

// `db:orders` names the system `orders`; `dom:/orders::orders` names an element of a page, whatever its last segment.
function namesUnderItsFamily(named: string, system: string): boolean {
  const separator = named.indexOf(':');
  return separator > 0 && !named.startsWith('dom:') && named.slice(separator + 1) === system;
}
