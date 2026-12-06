import fs from 'node:fs';
import path from 'node:path';
import { renameStepHeads } from './rename-step-heads';

/** `npx tsx tools/codemods/rename-step-heads/cli.ts <root>… [--write]`: shows the step heads still written under their former names, and renames them with --write. */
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

let heads = 0;
for (const file of (roots.length > 0 ? roots : ['.']).flatMap((root) => textFiles(path.resolve(root)))) {
  const result = renameStepHeads(fs.readFileSync(file, 'utf8'));
  if (result.renamed === 0) continue;
  heads += result.renamed;
  console.log(`${write ? 'renamed' : 'would rename'}  ${path.relative(process.cwd(), file)}: ${result.renamed} head(s)`);
  if (write) fs.writeFileSync(file, result.content);
}

console.log(`\n${heads} head(s) ${write ? 'renamed' : 'to rename'}.`);
