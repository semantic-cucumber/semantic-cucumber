import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { inModulePackage } from '../../../src/authoring/source/module-package';

describe('the module type of a folder', () => {
  const made: string[] = [];
  afterEach(() => made.splice(0).forEach((directory) => fs.rmSync(directory, { recursive: true, force: true })));

  function project(manifest: Record<string, unknown> | undefined): string {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'semantic-package-type-'));
    made.push(root);
    if (manifest !== undefined) fs.writeFileSync(path.join(root, 'package.json'), JSON.stringify(manifest));
    fs.mkdirSync(path.join(root, 'test/integration'), { recursive: true });
    return root;
  }

  it('is read from the nearest package.json up from the folder', () => {
    expect(inModulePackage(path.join(project({ type: 'module' }), 'test/integration'))).toBe(true);
    expect(inModulePackage(path.join(project({ type: 'commonjs' }), 'test/integration'))).toBe(false);
    expect(inModulePackage(path.join(project({ name: 'shop' }), 'test/integration'))).toBe(false);
  });

  it('is false for a package.json that cannot be read', () => {
    const root = project(undefined);
    fs.writeFileSync(path.join(root, 'package.json'), '{ "type": "module",');

    expect(inModulePackage(path.join(root, 'test/integration'))).toBe(false);
  });

  it('is the nearest package.json that decides, a nested one included', () => {
    const root = project({ type: 'module' });
    fs.writeFileSync(path.join(root, 'test/package.json'), JSON.stringify({ type: 'commonjs' }));

    expect(inModulePackage(path.join(root, 'test/integration'))).toBe(false);
  });
});
