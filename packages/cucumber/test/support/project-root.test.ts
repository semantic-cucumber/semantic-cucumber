import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { describe, expect, it } from 'vitest';
import { projectRootOf } from '../../src/support/project-root';

describe('the root of a project', () => {
  it('is the nearest folder above that holds a package.json', () => {
    const project = fs.mkdtempSync(path.join(os.tmpdir(), 'project-'));
    fs.writeFileSync(path.join(project, 'package.json'), '{}');
    const tests = path.join(project, 'test', 'integration');
    fs.mkdirSync(tests, { recursive: true });

    expect(projectRootOf(tests)).toBe(project);
  });

  it('is the folder itself when it holds the package.json', () => {
    const project = fs.mkdtempSync(path.join(os.tmpdir(), 'project-'));
    fs.writeFileSync(path.join(project, 'package.json'), '{}');

    expect(projectRootOf(project)).toBe(project);
  });

  it('is unknown when no folder above holds a package.json', () => {
    const lonely = fs.mkdtempSync(path.join(os.tmpdir(), 'lonely-'));

    expect(projectRootOf(lonely)).toBeUndefined();
  });
});
