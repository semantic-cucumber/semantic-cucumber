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
    const [temporary, elsewhere] = [path.join(work, 'temporary'), path.join(work, 'elsewhere')];
    fs.mkdirSync(path.join(temporary, 'orders'), { recursive: true });
    fs.mkdirSync(elsewhere);
    fs.symlinkSync(path.join(temporary, 'orders'), path.join(elsewhere, 'orders'));

    expect(isTemporaryFolder(path.join(elsewhere, 'orders'), [temporary])).toBe(true);
  });

  it('is not a folder whose name only starts like a temporary one', () => {
    // Siblings under one real folder: on macOS '/tmp' resolves to '/private/tmp', which '/tmpwork' does not start with.
    expect(isTemporaryFolder(path.join(work, 'tmpwork', 'orders'), [path.join(work, 'tmp')])).toBe(false);
    expect(isTemporaryFolder(path.join(os.homedir(), 'projects', 'orders'), ['/tmp'])).toBe(false);
  });
});
