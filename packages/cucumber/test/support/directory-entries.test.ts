import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { directoryEntries } from '../../src/support/directory-entries';
import { canSymlink } from '../fixtures/symlinks';

let root: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'sc-entries-'));
  fs.mkdirSync(path.join(root, 'shared/steps'), { recursive: true });
  fs.writeFileSync(path.join(root, 'shared/steps/order.steps.ts'), '');
  fs.mkdirSync(path.join(root, 'suite'));
});

afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true });
});

const entriesOf = (relative: string) => directoryEntries(path.join(root, relative)).map(({ name, kind }) => [name, kind]);

describe('the entries of a directory', () => {
  it.skipIf(!canSymlink)('reads a link to a directory as a directory, under the link’s own path', () => {
    fs.symlinkSync(path.join(root, 'shared/steps'), path.join(root, 'suite/steps'));

    expect(directoryEntries(path.join(root, 'suite'))).toEqual([{ name: 'steps', path: path.join(root, 'suite/steps'), kind: 'directory' }]);
  });

  it.skipIf(!canSymlink)('reads a link to a file as a file', () => {
    fs.symlinkSync(path.join(root, 'shared/steps/order.steps.ts'), path.join(root, 'suite/order.steps.ts'));

    expect(entriesOf('suite')).toEqual([['order.steps.ts', 'file']]);
  });

  it.skipIf(!canSymlink)('leaves out a link that points nowhere', () => {
    fs.symlinkSync(path.join(root, 'missing'), path.join(root, 'suite/steps'));

    expect(entriesOf('suite')).toEqual([]);
  });

  it.skipIf(!canSymlink)('leaves out a link back to a directory above it, which a walk would follow forever', () => {
    fs.symlinkSync(root, path.join(root, 'suite/loop'));
    fs.symlinkSync(path.join(root, 'suite'), path.join(root, 'suite/itself'));

    expect(entriesOf('suite')).toEqual([]);
  });

  it('lists in name order', () => {
    fs.writeFileSync(path.join(root, 'suite/b.ts'), '');
    fs.mkdirSync(path.join(root, 'suite/a'));

    expect(entriesOf('suite')).toEqual([
      ['a', 'directory'],
      ['b.ts', 'file'],
    ]);
  });
});
