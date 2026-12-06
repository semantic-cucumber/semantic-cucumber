import fs from 'node:fs';
import path from 'node:path';
import { readPages } from '../../../packages/cucumber/src/analysis/declarations/pages';
import { migrateOneForm } from './migrate-one-form';

/** `npx tsx tools/codemods/migrate-one-form/cli.ts <root> [--write]`: shows the 103 switch of a corpus, writes it with --write. */
const [root = '.', ...flags] = process.argv.slice(2);
const write = flags.includes('--write');
const SKIPPED = new Set(['node_modules', 'dist', '.git', 'reports', 'coverage', '.yalc']);

function sourceFiles(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return SKIPPED.has(entry.name) || entry.name.startsWith('.') ? [] : sourceFiles(full);
    return /\.(ts|js|mjs|cjs)$/.test(entry.name) && !entry.name.endsWith('.d.ts') ? [full] : [];
  });
}

const files = sourceFiles(path.resolve(root));
const sources = new Map(files.map((file) => [file, fs.readFileSync(file, 'utf8')]));

// A page's elements show what is there now, a toaster's journal excepted: read by .holdsIn.
const shown = new Set(
  [...sources.values()].flatMap((source) =>
    readPages(source).flatMap((page) =>
      page.regions.map((region) => `${page.variable}.${region.key}${region.kind === 'TOASTER' ? '.shown' : ''}`),
    ),
  ),
);

let steps = 0;
const manual: string[] = [];
for (const [file, source] of sources) {
  if (!/\b(Given|When|Then)\.(SideEffect|State|OperationRequested|ActorPerforms)\b/.test(source)) continue;
  const relative = path.relative(path.resolve(root), file);
  const result = migrateOneForm(source, { shown, file: relative });
  manual.push(...result.manual);
  if (result.migrated === 0) continue;
  steps += result.migrated;
  console.log(`${write ? 'migrated' : 'would migrate'}  ${relative}: ${result.migrated} step(s)`);
  if (write) fs.writeFileSync(file, result.content);
}

console.log(`\n${steps} step(s) ${write ? 'migrated' : 'to migrate'}.`);
if (manual.length > 0) console.log(`\nLeft to a person (${manual.length}):\n${manual.map((line) => `  ${line}`).join('\n')}`);
