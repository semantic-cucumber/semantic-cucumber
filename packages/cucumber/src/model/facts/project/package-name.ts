const PACKAGE_SCOPE = /^@[^/]+\//;

/** A package name without its npm scope: `@demo-shop/orders` → `orders`. */
export function unscopedName(name: string): string {
  return name.replace(PACKAGE_SCOPE, '');
}
