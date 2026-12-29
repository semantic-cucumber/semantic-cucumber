import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { projectFolderOf, projectName } from '../../../src/workspace/registry/project-name';

let project: string;

beforeEach(() => {
  project = fs.mkdtempSync(path.join(os.tmpdir(), 'semantic-cucumber-name-'));
});

afterEach(() => {
  fs.rmSync(project, { recursive: true, force: true });
});

function packageNamed(folder: string, name: string): void {
  fs.mkdirSync(folder, { recursive: true });
  fs.writeFileSync(path.join(folder, 'package.json'), JSON.stringify({ name }));
}

describe('the name of a project', () => {
  it('is the name of the package the command runs in, before that of a package inside its suite root', () => {
    const suiteRoot = path.join(project, 'test', 'integration');
    packageNamed(project, 'orders');
    packageNamed(suiteRoot, 'orders-integration-tests');

    expect(projectName(suiteRoot, project)).toBe('orders');
  });

  it('is the name of the package of its suite root when the command runs where no package is', () => {
    const suiteRoot = path.join(project, 'test', 'integration');
    packageNamed(suiteRoot, 'orders-integration-tests');

    expect(projectName(suiteRoot, project)).toBe('orders-integration-tests');
  });

  it.each([
    ['without a name', '{}'],
    ['with an empty name', '{ "name": "" }'],
    ['that cannot be read', '{ "name": '],
  ])('is the name of the package of its suite root when the package the command runs in is one %s', (_case, written) => {
    const suiteRoot = path.join(project, 'test', 'integration');
    fs.writeFileSync(path.join(project, 'package.json'), written);
    packageNamed(suiteRoot, 'orders-integration-tests');

    expect(projectName(suiteRoot, project)).toBe('orders-integration-tests');
  });

  it('is that of its suite when --root reaches it from another project, never the name of that one', () => {
    const elsewhere = path.join(project, 'tools');
    const suiteRoot = path.join(project, 'orders');
    packageNamed(elsewhere, 'tools');
    packageNamed(suiteRoot, 'orders');

    expect(projectName(suiteRoot, elsewhere)).toBe('orders');
  });

  it('is that of the project above the suite --root reaches, down to the folder both projects share', () => {
    const elsewhere = path.join(project, 'billing');
    const suiteRoot = path.join(project, 'loans', 'test', 'integration');
    packageNamed(project, 'monorepo');
    packageNamed(elsewhere, 'billing');
    fs.mkdirSync(suiteRoot, { recursive: true });
    expect(projectName(suiteRoot, elsewhere)).toBe('integration');

    packageNamed(path.join(project, 'loans'), 'loans');

    expect(projectName(suiteRoot, elsewhere)).toBe('loans');
    expect(projectFolderOf(suiteRoot, elsewhere)).toBe(path.join(project, 'loans'));
  });

  it('is the name of its suite root folder when no package names it', () => {
    const suiteRoot = path.join(project, 'integration-tests');
    fs.mkdirSync(suiteRoot);

    expect(projectName(suiteRoot, project)).toBe('integration-tests');
  });
});
