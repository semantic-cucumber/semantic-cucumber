import fs from 'node:fs';

/** Nothing when the file is absent or unreadable. */
export function jsonIn(file: string): unknown {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return undefined;
  }
}

/** What a file holds beyond the fields this version writes: a later version's additions, which a rewrite keeps. */
export function unknownFieldsOf(content: unknown, known: readonly string[]): Record<string, unknown> {
  if (typeof content !== 'object' || content === null || Array.isArray(content)) return {};
  return Object.fromEntries(Object.entries(content).filter(([field]) => !known.includes(field)));
}
