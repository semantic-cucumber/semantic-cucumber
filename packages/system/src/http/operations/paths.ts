import { capturingPattern, parameterNamesOf, routePattern } from '../route-template';

export function pathnameOf(url: string): string {
  return new URL(url, 'http://x').pathname;
}

/**
 * `('/orders/:orderId/items/:itemId/returns', '/orders/o1/items/i1/returns')` gives `{ orderId: 'o1', itemId: 'i1' }`. It
 * replaces a `url.includes(…)`, which finds "order-1" in "order-10", a silent false positive.
 */
export function pathParameters(pattern: string, path: string): Record<string, string> {
  const names = parameterNamesOf(pattern);
  const found = new RegExp(`^${capturingPattern(pattern)}$`).exec(path);
  if (found === null) return {};

  return Object.fromEntries(names.map((name, index) => [name, decoded(found[index + 1] ?? '')]));
}

/** A path parameter as the scenario posed it: a client that encodes its URL sends `%40` for `@`. */
function decoded(segment: string): string {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}

export function pathPattern(path: string): RegExp {
  return new RegExp(`^${routePattern(path)}$`);
}
