import fs from 'node:fs';
import path from 'node:path';
import { migrateProofVerbs } from './migrate-proof-verbs';
import { targetFamilies } from './target-families';

/** `npx tsx tools/codemods/migrate-proof-verbs/cli.ts <root> [--write]`: shows the 105 switch of a corpus, writes it with --write. */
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
const familyOf = targetFamilies([...sources.values()]);

let checks = 0;
const manual: string[] = [];
for (const [file, source] of sources) {
  if (!/\.(changedIn|unchangedIn|requestedIn|holdsIn)\(/.test(source)) continue;
  const relative = path.relative(path.resolve(root), file);
  const result = migrateProofVerbs(source, { familyOf, file: relative });
  manual.push(...result.manual);
  if (result.migrated === 0) continue;
  checks += result.migrated;
  console.log(`${write ? 'migrated' : 'would migrate'}  ${relative}: ${result.migrated} check(s)`);
  if (write) fs.writeFileSync(file, result.content);
}

console.log(`\n${checks} check(s) ${write ? 'migrated' : 'to migrate'}.`);
if (manual.length > 0) console.log(`\nLeft to a person (${manual.length}):\n${manual.map((line) => `  ${line}`).join('\n')}`);
