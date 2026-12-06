const DATA_FAMILIES: ReadonlySet<string> = new Set(['database', 'cache', 'storage']);

/** What a system keeps rather than receives: a database, a cache, the storage of a browser. */
export function isDataFamily(family: string): boolean {
  return DATA_FAMILIES.has(family);
}
