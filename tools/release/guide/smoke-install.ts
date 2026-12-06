/**
 * Installs the published packages in an empty project, as a user does, and has TypeScript read a file importing each:
 *   npx tsx tools/release/guide/smoke-install.ts packs              the archives the workspace packs now
 *   npx tsx tools/release/guide/smoke-install.ts registry <version>  the packages npm serves
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PUBLISHED } from '../released-manifest';

const [source, version] = process.argv.slice(2);
if (source !== 'packs' && !(source === 'registry' && version !== undefined)) throw new Error('Usage: smoke-install packs | registry <version>');

const lib = path.resolve(import.meta.dirname, '../../..');
const project = fs.mkdtempSync(path.join(os.tmpdir(), 'semantic-cucumber-smoke-'));
const run = (command: string, args: readonly string[], cwd = project): string => {
  try {
    return execFileSync(command, args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  } catch (error) {
    const { stdout, stderr } = error as { stdout?: string; stderr?: string };
    console.error(`${command} ${args.join(' ')} failed in ${cwd}:\n${stdout ?? ''}${stderr ?? ''}`);
    process.exit(1);
  }
};

const installed = source === 'packs' ? packs() : PUBLISHED.map((name) => `@semantic-cucumber/${name}@${version}`);
fs.writeFileSync(path.join(project, 'package.json'), JSON.stringify({ name: 'smoke', private: true, type: 'module' }, null, 2));
run('npm', ['install', '--no-audit', '--no-fund', '--registry', 'https://registry.npmjs.org', ...installed, '@cucumber/cucumber@^11', 'typescript@~5.6', '@types/node@^22']);

fs.writeFileSync(
  path.join(project, 'smoke.ts'),
  PUBLISHED.map((name, index) => `import * as package${index} from '@semantic-cucumber/${name}';\nexport type Package${index} = typeof package${index};`).join('\n'),
);
fs.writeFileSync(
  path.join(project, 'tsconfig.json'),
  JSON.stringify({ compilerOptions: { strict: true, module: 'nodenext', moduleResolution: 'nodenext', target: 'es2022', noEmit: true, skipLibCheck: false, types: ['node'] }, files: ['smoke.ts'] }, null, 2),
);
run('npx', ['tsc', '-p', 'tsconfig.json']);
run('npx', ['semantic-cucumber', '--help']);
console.log(`The ${PUBLISHED.length} packages install from ${source === 'packs' ? 'their archives' : `npm at ${version}`}, their types read, and the command answers (${project}).`);

function packs(): string[] {
  const folder = path.join(project, 'packs');
  fs.mkdirSync(folder);
  return PUBLISHED.map((name) => {
    const [packed] = JSON.parse(run('npm', ['pack', '--json', '--pack-destination', folder], path.join(lib, 'packages', name))) as { filename: string }[];
    return path.join(folder, packed!.filename);
  });
}
