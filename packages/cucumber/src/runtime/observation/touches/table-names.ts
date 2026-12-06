// The catalogue lists the current schema's tables by their bare name; a view may name its table with the schema.
export function bareNameOf(table: string): string {
  return table.slice(table.lastIndexOf('.') + 1);
}

/** Whether a table is one the project ignores, `*` matching any run of characters. */
export function ignoredTables(ignore: readonly string[]): (table: string) => boolean {
  const patterns = ignore.map(patternOf);
  return (table) => patterns.some((pattern) => pattern.test(table));
}

function patternOf(glob: string): RegExp {
  const escaped = glob.split('*').map((part) => part.replace(/[.+?^${}()|[\]\\]/g, '\\$&'));
  return new RegExp(`^${escaped.join('.*')}$`);
}
