import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { withoutTheFoldersOfThisMachine } from '../../../src/entry-points/formatters/folders-of-this-machine';

let folder: string;
beforeEach(() => {
  folder = fs.mkdtempSync(path.join(os.tmpdir(), 'folders-of-this-machine-'));
});
afterEach(() => fs.rmSync(folder, { recursive: true, force: true }));

describe('the folders of this machine', () => {
  it('are known under the name a link gives them and the one it leads to', () => {
    const real = path.join(folder, 'real');
    const link = path.join(folder, 'link');
    fs.mkdirSync(real);
    fs.symlinkSync(real, link);

    expect(withoutTheFoldersOfThisMachine(link)(`${link}/a.ts, ${fs.realpathSync(real)}/b.ts`)).toBe('a.ts, b.ts');
  });

  it('count the repository of the project, whose other packages are written from the project', () => {
    execFileSync('git', ['init', '--quiet'], { cwd: folder });
    const project = path.join(folder, 'packages', 'api');
    fs.mkdirSync(project, { recursive: true });

    expect(withoutTheFoldersOfThisMachine(project)(`${folder}/packages/lib/prices.json`)).toBe('../../packages/lib/prices.json');
  });

  // A CI often mounts a repository another user owns, which git refuses to read.
  it('count the repository git cannot read', () => {
    fs.mkdirSync(path.join(folder, '.git'));
    const project = path.join(folder, 'packages', 'api');
    fs.mkdirSync(project, { recursive: true });

    expect(withoutTheFoldersOfThisMachine(project)(`${folder}/packages/lib/prices.json`)).toBe('../../packages/lib/prices.json');
  });

  it('are those of the user too', () => {
    expect(withoutTheFoldersOfThisMachine(folder)(`${os.homedir()}/.shop/o1.pdf`)).toBe('~/.shop/o1.pdf');
  });
});
