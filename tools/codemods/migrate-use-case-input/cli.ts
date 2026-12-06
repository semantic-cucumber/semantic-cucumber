import fs from 'node:fs';
import path from 'node:path';
import { inputKeysDeclaredIn, migrateUseCaseInput } from './migrate-use-case-input';

/**
 * `npx tsx tools/codemods/migrate-use-case-input/cli.ts <root> [--write]`: shows the switch of the 187 and the 189 on a
 * project, writes it with --write. Run once: an exec of a route written `(http, line: CartLine)` after the switch reads
 * as an exec of before it, whose second parameter was the actor.
 */
const [root = '.', ...flags] = process.argv.slice(2);
const write = flags.includes('--write');
const SKIPPED = new Set(['node_modules', 'dist', '.git', 'reports', 'coverage', '.yalc']);

function sourceFiles(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return SKIPPED.has(entry.name) || entry.name.startsWith('.') ? [] : sourceFiles(full);
    return entry.name.endsWith('.ts') && !entry.name.endsWith('.d.ts') ? [full] : [];
  });
}

const sources = sourceFiles(path.resolve(root)).map((file) => ({ file, source: fs.readFileSync(file, 'utf8') }));
const declared = inputKeysDeclaredIn(sources);

let edits = 0;
const manual: string[] = [];
for (const { file, source } of sources) {
  if (!/\bexec\b|\.performs\(/.test(source)) continue;
  const relative = path.relative(path.resolve(root), file);
  const result = migrateUseCaseInput(source, relative, declared);
  manual.push(...result.manual);
  if (result.migrated === 0) continue;
  edits += result.migrated;
  console.log(`${write ? 'migrated' : 'would migrate'}  ${relative}: ${result.migrated} place(s)`);
  if (write) fs.writeFileSync(file, result.content);
}

console.log(`\n${edits} place(s) ${write ? 'migrated' : 'to migrate'}.`);
if (manual.length > 0) console.log(`\nLeft to a person (${manual.length}):\n${manual.map((line) => `  ${line}`).join('\n')}`);
