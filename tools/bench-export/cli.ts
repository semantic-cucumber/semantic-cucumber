import fs from 'node:fs';
import path from 'node:path';
import { GITHUB_WORKFLOW_FILE, GITIGNORE, githubWorkflow, isLeftBehind, NPMRC, pipeline, rootManifest } from './bench-files';

const root = path.resolve(import.meta.dirname, '../..');
const bench = path.join(root, 'apps/demo-shop');

/**
 * Exports demo-shop as a repository of its own, into an empty or former export folder:
 *   npx tsx tools/bench-export/cli.ts <folder> <lib version>
 * The bench of the monorepo stays the source; the export is written again whole, its .git kept.
 */
function main([target, version]: string[]): void {
  if (target === undefined || version === undefined) throw new Error('Usage: bench-export <folder> <lib version, e.g. 0.1.0-alpha.1>');
  fs.mkdirSync(target, { recursive: true });
  for (const entry of fs.readdirSync(target)) if (entry !== '.git') fs.rmSync(path.join(target, entry), { recursive: true, force: true });
  fs.cpSync(bench, target, { recursive: true, filter: (source) => !isLeftBehind(path.relative(bench, source).split(path.sep).join('/')) });
  const rootTools = (JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')) as { devDependencies: Record<string, string> }).devDependencies;
  const cucumber = (JSON.parse(fs.readFileSync(path.join(bench, 'orders/package.json'), 'utf8')) as { devDependencies: Record<string, string> }).devDependencies['@cucumber/cucumber'] ?? '11.3.0';
  const manifest = rootManifest({ lib: version, cucumber, tsx: rootTools.tsx ?? '^4', typescript: rootTools.typescript ?? '5.5.4', vitest: rootTools.vitest ?? '^2', nodeTypes: rootTools['@types/node'] ?? '^22' });
  fs.writeFileSync(path.join(target, 'package.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  fs.writeFileSync(path.join(target, '.npmrc'), NPMRC);
  fs.writeFileSync(path.join(target, '.gitignore'), GITIGNORE);
  // No job hands the results to their repository: the guide of the pages adds it, as it does in a user's project.
  fs.writeFileSync(path.join(target, '.gitlab-ci.yml'), pipeline());
  fs.mkdirSync(path.dirname(path.join(target, GITHUB_WORKFLOW_FILE)), { recursive: true });
  fs.writeFileSync(path.join(target, GITHUB_WORKFLOW_FILE), githubWorkflow());
  console.log(`demo-shop exported to ${target}, the lib at ${version}.`);
}

main(process.argv.slice(2));
