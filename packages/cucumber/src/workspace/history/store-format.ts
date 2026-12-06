import fs from 'node:fs';
import path from 'node:path';

/**
 * The format of what the library keeps outside a project — a store, the registry —, which this version reads and
 * writes. A project brings its own version of the library to files shared by the machine, the team and the CI: a
 * later version that lays them out otherwise raises the number, and this one then leaves them alone.
 */
export const KNOWN_FORMAT = 1;

const FORMAT_FILE = 'format.json';

/** The format a file's content says it was written in: the first one when it says none, as every file written before the number. */
export function formatWrittenIn(content: unknown): number {
  const format = (content as { readonly format?: unknown } | null | undefined)?.format;
  return typeof format === 'number' && Number.isInteger(format) ? format : KNOWN_FORMAT;
}

/** Whether a later version of the library wrote the store at `root`: its layout is no longer the one this version knows. */
export function storeIsNewer(root: string): boolean {
  try {
    return formatWrittenIn(JSON.parse(fs.readFileSync(path.join(root, FORMAT_FILE), 'utf8'))) > KNOWN_FORMAT;
  } catch {
    return false;
  }
}

/** What a file holds beyond the fields this version writes: a later version's additions, which a rewrite keeps. */
export function unknownFieldsOf(content: unknown, known: readonly string[]): Record<string, unknown> {
  if (typeof content !== 'object' || content === null || Array.isArray(content)) return {};
  return Object.fromEntries(Object.entries(content).filter(([field]) => !known.includes(field)));
}

/** The JSON a file holds; nothing when it is absent or unreadable. */
export function jsonIn(file: string): unknown {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return undefined;
  }
}
