import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { formatWrittenIn, storeIsNewer } from '../../../src/workspace/history/store-format';

let root: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'store-format-'));
});

afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true });
});

describe('the format a file says it was written in', () => {
  it('is the first one when the file says none: every file written before the number existed', () => {
    expect(formatWrittenIn({ projects: [] })).toBe(1);
    expect(formatWrittenIn(undefined)).toBe(1);
    expect(formatWrittenIn({ format: 'two' })).toBe(1);
  });

  it('is the number the file bears', () => {
    expect(formatWrittenIn({ format: 2 })).toBe(2);
  });
});

describe('a store written by a later version of the library', () => {
  it('is told by the number at its root', () => {
    fs.writeFileSync(path.join(root, 'format.json'), JSON.stringify({ format: 2 }));

    expect(storeIsNewer(root)).toBe(true);
  });

  it('is not a store without a number, nor one of the format this library writes, nor a folder that does not exist yet', () => {
    expect(storeIsNewer(root)).toBe(false);
    expect(storeIsNewer(path.join(root, 'absent'))).toBe(false);
    fs.writeFileSync(path.join(root, 'format.json'), JSON.stringify({ format: 1 }));
    expect(storeIsNewer(root)).toBe(false);
  });
});
