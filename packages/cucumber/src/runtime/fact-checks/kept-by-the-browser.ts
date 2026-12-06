import type { KeptByTheBrowser } from '@semantic-cucumber/system';

/** A key of a storage or a store of a database of the browser: one value under one name, compared with its mark as a whole. */
export function isKeptByTheBrowser(target: unknown): target is KeptByTheBrowser<unknown> & { readonly name: string } {
  return (target as { keptByTheBrowser?: unknown } | null)?.keptByTheBrowser === true;
}
