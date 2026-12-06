import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';

const packageRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// Its steps are TypeScript, its package.json says "type": "module", and it has no Cucumber configuration of its own.
const suite = path.join(packageRoot, 'test/fixtures/module-package-suite');
const bin = path.join(packageRoot, 'bin/semantic-cucumber.js');
// A machine where ts-node resolves from the project, as a devDependency or a global NODE_PATH makes it.
const tsNodeOnThePath = path.join(packageRoot, 'test/fixtures/ts-node-refusing-modules');

it('loads the TypeScript steps of an ES module package as modules, though ts-node resolves from the project', () => {
  const reports = fs.mkdtempSync(path.join(os.tmpdir(), 'semantic-module-steps-'));

  const played = spawnSync(process.execPath, [bin, 'run', '--root', suite, '--reports', reports, '--no-serve'], {
    cwd: packageRoot,
    env: { ...process.env, NODE_PATH: tsNodeOnThePath },
    encoding: 'utf8',
    timeout: 60_000,
  });

  expect(`${played.stdout}${played.stderr}`).not.toContain('expected a CommonJS module');
  expect(played.status).toBe(0);
  fs.rmSync(reports, { recursive: true, force: true });
}, 70_000);
