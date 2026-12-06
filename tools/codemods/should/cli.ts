import fs from 'node:fs';
import path from 'node:path';
import { rewrittenAssertions, type RewrittenFile } from './assertion-calls';
import { withoutReadingAnnotations } from './reading-annotations';
import { summaryOf, type FileOutcome } from './run-summary';
import { TypedProjects } from './typed-projects';

/** `npx tsx tools/codemods/should/cli.ts <root>… [--write]`: lists what the rules would rewrite and leave, and rewrites with --write. */
const flags = process.argv.slice(2);
const write = flags.includes('--write');
const roots = flags.filter((flag) => !flag.startsWith('--'));
const SKIPPED = new Set(['node_modules', 'dist', '.git', 'reports', '.yalc']);
const projects = new TypedProjects();

function sourceFiles(target: string): string[] {
  if (!fs.statSync(target).isDirectory()) return [target];
  return fs.readdirSync(target, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(target, entry.name);
    if (entry.isDirectory()) return SKIPPED.has(entry.name) ? [] : sourceFiles(full);
    return /\.tsx?$/.test(entry.name) && !entry.name.endsWith('.d.ts') ? [full] : [];
  });
}

// The typed rule reads the files as their project compiles them, so it runs on the text found on disk, before any other.
function withChecksCarried(file: string, before: string): RewrittenFile {
  if (!before.includes('Asserts')) return { source: before, rewrites: [], reports: [] };
  const checked = projects.checkedFile(file);
  if (checked === undefined) return { source: before, rewrites: [], reports: [{ line: 1, reason: 'no TypeScript project includes the file' }] };
  return rewrittenAssertions(checked.file, checked.checker);
}

function outcomeOf(file: string): FileOutcome {
  const before = fs.readFileSync(file, 'utf8');
  const { source, rewrites, reports } = withChecksCarried(file, before);
  const after = withoutReadingAnnotations(source, file);
  if (write && after !== before) fs.writeFileSync(file, after);
  return { file: path.relative(process.cwd(), file), changed: after !== before, rewrites, reports };
}

const files = (roots.length > 0 ? roots : ['.']).flatMap((root) => sourceFiles(path.resolve(root)));
console.log(summaryOf(files.map(outcomeOf), write));
