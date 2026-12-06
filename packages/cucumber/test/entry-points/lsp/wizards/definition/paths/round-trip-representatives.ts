import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { projectAt } from './explored-starts';
import { representativesOf, writingFamilyOf, type WritingFamily } from './round-trip-families';

/**
 * Writes `round-trip-representatives.json`: the definitions of demo-shop that stand for each way of writing one.
 * Kept as a file so that a change of demo-shop changes the round trip only through a diff read. Run again with
 * `npx tsx round-trip-representatives.ts`, the whole list with `--all`.
 */

const DEMO_SHOP = fileURLToPath(new URL('../../../../../../../../apps/demo-shop', import.meta.url));
export const ROUND_TRIP_PROJECTS = ['orders', 'inventory', 'shipping', 'customers', 'catalog', 'notifications', 'storefront'] as const;

export interface Representative {
  readonly project: string;
  readonly file: string;
  readonly line: number;
  readonly pattern: string;
  readonly writing: WritingFamily;
}

function handWrittenOf(name: string): Representative[] {
  const project = projectAt(path.join(DEMO_SHOP, name));
  return project.declarations
    .filter((declaration) => declaration.file.startsWith('steps/') && declaration.operation !== undefined)
    .map((declaration) => {
      const readers = project.stepsReading(declaration);
      const under = (reader: (typeof readers)[number]) => project.textOf(reader.file).split('\n')[reader.step.line + 1]?.trim() ?? '';
      const argument = { table: readers.some((reader) => under(reader).startsWith('|')), docString: readers.some((reader) => /^("""|```)/.test(under(reader))) };
      return { project: name, file: declaration.file, line: declaration.line, pattern: String(declaration.pattern), writing: writingFamilyOf(declaration, project.systems, project.actorTypes, argument) };
    });
}

if (process.argv[1] !== undefined && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const all = ROUND_TRIP_PROJECTS.flatMap(handWrittenOf);
  const chosen = process.argv.includes('--all') ? all : representativesOf(all);
  const target = path.join(path.dirname(fileURLToPath(import.meta.url)), process.argv.includes('--all') ? 'round-trip-all.json' : 'round-trip-representatives.json');
  fs.writeFileSync(target, `${JSON.stringify(chosen, null, 1)}\n`);
  console.log(`${chosen.length} of ${all.length} definitions, ${new Set(all.map((entry) => entry.writing.family)).size} families → ${target}`);
}
