import fs from 'node:fs';
import path from 'node:path';

/** What fails when a promised element is removed or changes: a test, or the reason why none is written. */
export type Guard = { readonly test: string; readonly title: string } | { readonly accepted: string };

export type GuardTable = Readonly<Record<string, Guard>>;

const ROOT = path.resolve(import.meta.dirname, '../..');
export const GUARDS_FILE = path.join(import.meta.dirname, 'guards.json');

export function guardTable(): GuardTable {
  return JSON.parse(fs.readFileSync(GUARDS_FILE, 'utf8')) as GuardTable;
}

function textOfTheTest(file: string): string | undefined {
  const test = path.join(ROOT, file);
  return fs.existsSync(test) ? fs.readFileSync(test, 'utf8') : undefined;
}

/** What the table lacks to say, of each promised element, what guards it. */
export function gapsOf(promised: readonly string[], table: GuardTable, textOf: (file: string) => string | undefined = textOfTheTest): string[] {
  const known = new Set(promised);
  const unguarded = promised.filter((element) => table[element] === undefined).map((element) => `${element}: no guard is named`);
  const orphans = Object.keys(table).filter((element) => !known.has(element)).map((element) => `${element}: no longer promised`);
  return [...unguarded, ...orphans, ...Object.entries(table).flatMap(([element, guard]) => gapOf(element, guard, textOf))];
}

function gapOf(element: string, guard: Guard, textOf: (file: string) => string | undefined): string[] {
  if ('accepted' in guard) return guard.accepted.trim() === '' ? [`${element}: accepted without a reason`] : [];
  const text = textOf(guard.test);
  if (text === undefined) return [`${element}: ${guard.test} does not exist`];
  return text.includes(guard.title) ? [] : [`${element}: ${guard.test} has no test "${guard.title}"`];
}
