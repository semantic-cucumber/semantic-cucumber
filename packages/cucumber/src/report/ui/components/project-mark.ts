/**
 * A project's mark on the home pages: two letters and a hue of its own, so that switching projects shows at a
 * glance, before any name is read.
 */
export interface ProjectMark {
  readonly letters: string;
  /** An angle on the colour wheel, 0 to 359. */
  readonly hue: number;
}

/**
 * The first letters of the first and last words of the name, a scope (`@scope/`) left out: `shop-orders` reads
 * SO. A name of one word gives its first two letters: `@demo-shop/orders` reads OR.
 */
export function projectMonogram(name: string): string {
  const words = name
    .replace(/^@[^/]+\//, '')
    .split(/[^\p{L}\p{N}]+/u)
    .filter((word) => word.length > 0);
  if (words.length === 0) return '?';
  const letters = words.length === 1 ? words[0]!.slice(0, 2) : `${words[0]![0]}${words[words.length - 1]![0]}`;
  return letters.toUpperCase();
}

/** A hue drawn from the project's path, the same at every page and every launch: two clones of one name differ. */
export function projectHue(key: string): number {
  let hash = 0;
  for (const character of key) hash = (hash * 31 + character.codePointAt(0)!) >>> 0;
  return hash % 360;
}

export function projectMark(name: string, path: string): ProjectMark {
  return { letters: projectMonogram(name), hue: projectHue(path) };
}
