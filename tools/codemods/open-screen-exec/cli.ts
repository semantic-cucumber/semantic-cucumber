import fs from 'node:fs';
import path from 'node:path';
import { openScreenExec } from './open-screen-exec';

/**
 * `npx tsx tools/codemods/open-screen-exec/cli.ts <root> [--write]`: shows the execs of screens that lose the class
 * annotating their actor, writes them with --write. It does not judge whether a body reads a member of that class
 * (`customer.email`): the compiler says so afterwards, on the line that reads it. It also leaves an orphaned default or
 * `import * as` import, and does not see an exec referenced by name, an entry held in a constant or an exec wrapped in
 * a call, because following them takes the type checker and the compiler reports each of them.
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

let edits = 0;
const manual: string[] = [];
for (const file of sourceFiles(path.resolve(root))) {
  const source = fs.readFileSync(file, 'utf8');
  if (!/\bexec\b/.test(source)) continue;
  const relative = path.relative(path.resolve(root), file);
  const result = openScreenExec(source, relative);
  manual.push(...result.manual);
  if (result.migrated === 0) continue;
  edits += result.migrated;
  console.log(`${write ? 'migrated' : 'would migrate'}  ${relative}: ${result.migrated} place(s)`);
  if (write) fs.writeFileSync(file, result.content);
}

console.log(`\n${edits} place(s) ${write ? 'migrated' : 'to migrate'}.`);
if (manual.length > 0) console.log(`\nLeft to a person (${manual.length}):\n${manual.map((line) => `  ${line}`).join('\n')}`);
