/**
 * Scenario keys as a reader reads them: the place, then the name, in two aligned columns. The key itself,
 * `cancel-order.feature:10|The customer cancels their order`, is the library's, not a sentence.
 */
export function scenarioColumns(keys: readonly string[], indent: string): string[] {
  const rows = keys.map((key) => {
    const separator = key.indexOf('|');
    return separator === -1 ? [key, ''] : [key.slice(0, separator), key.slice(separator + 1)];
  });
  const width = Math.max(0, ...rows.map(([place]) => place!.length));
  return rows.map(([place, name]) => `${indent}${place!.padEnd(width)}   ${name}`.trimEnd());
}
