import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { isTemporaryFolder, MACHINE_TEMPORARY_ROOTS } from '../../../src/workspace/registry/temporary-folder';
import { canSymlink } from '../../fixtures/symlinks';

let work: string;

beforeEach(() => {
  work = fs.mkdtempSync(path.join(os.tmpdir(), 'semantic-cucumber-temporary-'));
});

afterEach(() => {
  fs.rmSync(work, { recursive: true, force: true });
});

describe('a temporary folder', () => {
  it('is one under the machine temporary folder', () => {
    expect(isTemporaryFolder(path.join(os.tmpdir(), 'copy', 'orders'), MACHINE_TEMPORARY_ROOTS)).toBe(true);
  });

  it('is one under /tmp and /private/tmp, which os.tmpdir() misses on macOS', () => {
    expect(isTemporaryFolder('/tmp/copy/orders', MACHINE_TEMPORARY_ROOTS)).toBe(true);
    expect(isTemporaryFolder('/private/tmp/claude/scratchpad/orders', MACHINE_TEMPORARY_ROOTS)).toBe(true);
  });

  it.skipIf(!canSymlink)('is one reached through a link, compared once resolved', () => {
    const real = path.join(work, 'real');
    fs.mkdirSync(real);
    const linked = fs.mkdtempSync(path.join(os.homedir(), '.semantic-cucumber-link-'));
    try {
      fs.symlinkSync(real, path.join(linked, 'orders'));
      expect(isTemporaryFolder(path.join(linked, 'orders'), [work])).toBe(true);
    } finally {
      fs.rmSync(linked, { recursive: true, force: true });
    }
  });

  it('is not a folder whose name only starts like a temporary one', () => {
    expect(isTemporaryFolder('/tmpwork/orders', ['/tmp'])).toBe(false);
    expect(isTemporaryFolder(path.join(os.homedir(), 'projects', 'orders'), ['/tmp'])).toBe(false);
  });
});
