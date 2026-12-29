import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { filesDerivingAnIdDirectly } from './project-id-rule';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

// The derivation, and the one file built on it.
const ALLOWED = new Set([
  'packages/cucumber/src/workspace/history/project-store.ts',
  'packages/cucumber/src/workspace/registry/identity/project-id.ts',
  'tools/project-id-guard/project-id-rule.ts',
]);

function codeFiles(): { path: string; text: string }[] {
  return execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', '--', ':(glob)packages/*/src/**', 'tools'], { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
    .split('\n')
    .filter((file) => /\.(tsx?|mts|cts)$/.test(file) && !/\.test\.(tsx?|mts|cts)$/.test(file) && fs.existsSync(path.join(ROOT, file)))
    .map((file) => ({ path: file, text: fs.readFileSync(path.join(ROOT, file), 'utf8') }));
}

describe('the id of a project', () => {
  it('is derived through the one function that names a project, everywhere in the code of the library and its tools', () => {
    const files = codeFiles();

    expect(files.map((file) => file.path)).toContain('packages/cucumber/src/workspace/registry/identity/project-id.ts');
    expect(filesDerivingAnIdDirectly(files, ALLOWED)).toEqual([]);
  });
});

describe('a file deriving the id of a project directly', () => {
  it('is named when it calls the derivation or keeps it under another name, unless it is allowed', () => {
    const files = [
      { path: 'calls.ts', text: 'const id = storeIdOf(project.name);' },
      { path: 'aliases.ts', text: 'const urlSlug = storeIdOf;' },
      { path: 'allowed.ts', text: 'const id = storeIdOf(folder);' },
      { path: 'other.ts', text: 'const id = storeIdOfFolder(folder);' },
      { path: 'prefixed.ts', text: 'const id = legacyStoreIdOf(folder);' },
    ];

    expect(filesDerivingAnIdDirectly(files, new Set(['allowed.ts']))).toEqual(['calls.ts', 'aliases.ts']);
  });
});
