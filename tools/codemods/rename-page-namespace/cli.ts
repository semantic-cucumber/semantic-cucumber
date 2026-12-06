import fs from 'node:fs';
import path from 'node:path';
import { renamePageNamespace } from './rename-page-namespace';

/** `npx tsx tools/codemods/rename-page-namespace/cli.ts <root>… [--write]`: shows the pages still declared with `Pages`, `Dom` and `By`, and writes them under `UI` with --write. */
const flags = process.argv.slice(2);
const write = flags.includes('--write');
const roots = flags.filter((flag) => !flag.startsWith('--'));
const SKIPPED = new Set(['node_modules', 'dist', '.git', 'reports', '.yalc']);

function textFiles(target: string): string[] {
  if (!fs.statSync(target).isDirectory()) return [target];
  return fs.readdirSync(target, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(target, entry.name);
    if (entry.isDirectory()) return SKIPPED.has(entry.name) ? [] : textFiles(full);
    return /\.(ts|tsx|js|mjs|cjs|md|json)$/.test(entry.name) && !entry.name.endsWith('.d.ts') ? [full] : [];
  });
}

let names = 0;
const manual: string[] = [];
for (const file of (roots.length > 0 ? roots : ['.']).flatMap((root) => textFiles(path.resolve(root)))) {
  const source = fs.readFileSync(file, 'utf8');
  const result = renamePageNamespace(source);
  const relative = path.relative(process.cwd(), file);
  if (result.manual) manual.push(relative);
  if (result.content === source) continue;
  names += result.renamed;
  console.log(`${write ? 'renamed' : 'would rename'}  ${relative}: ${result.renamed} name(s)`);
  if (write) fs.writeFileSync(file, result.content);
}

console.log(`\n${names} name(s) ${write ? 'renamed' : 'to rename'}.`);
if (manual.length > 0) console.log(`\nLeft to a person, the names coming from another module (${manual.length}):\n${manual.map((line) => `  ${line}`).join('\n')}`);
