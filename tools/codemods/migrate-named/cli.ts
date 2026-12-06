import fs from 'node:fs';
import path from 'node:path';
import { migrateNamed } from './migrate-named';

/** `npx tsx tools/codemods/migrate-named/cli.ts <root> [--write] [--default-actor <type>] [--free-placeholders]`: shows the 049 switch of a corpus, writes it with --write. */
const [root = '.', ...flags] = process.argv.slice(2);
const write = flags.includes('--write');
const defaultActorAt = flags.indexOf('--default-actor');
const defaultActor = defaultActorAt === -1 ? undefined : flags[defaultActorAt + 1];
const freePlaceholders = flags.includes('--free-placeholders');
const SKIPPED = new Set(['node_modules', 'dist', '.git', 'reports', 'coverage']);

function sourceFiles(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return SKIPPED.has(entry.name) || entry.name.startsWith('.') ? [] : sourceFiles(full);
    return entry.name.endsWith('.ts') && !entry.name.endsWith('.d.ts') ? [full] : [];
  });
}

let steps = 0;
const manual: string[] = [];
for (const file of sourceFiles(path.resolve(root))) {
  const source = fs.readFileSync(file, 'utf8');
  if (!/\b(Given|When|Then)\.[A-Z]/.test(source)) continue;
  const relative = path.relative(path.resolve(root), file);
  const result = migrateNamed(source, relative, { freePlaceholders, ...(defaultActor === undefined ? {} : { defaultActor }) });
  manual.push(...result.manual);
  if (result.migrated === 0) continue;
  steps += result.migrated;
  console.log(`${write ? 'migrated' : 'would migrate'}  ${relative}: ${result.migrated} step(s)`);
  if (write) fs.writeFileSync(file, result.content);
}

console.log(`\n${steps} step(s) ${write ? 'migrated' : 'to migrate'}.`);
if (manual.length > 0) console.log(`\nLeft to a person (${manual.length}):\n${manual.map((line) => `  ${line}`).join('\n')}`);
