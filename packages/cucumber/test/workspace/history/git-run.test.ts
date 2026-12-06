import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { gitRunner } from '../../../src/workspace/history/git-run';

describe('git, run in a folder', () => {
  it('gives what git prints', () => {
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'git-run-'));
    try {
      gitRunner(folder)(['init', '--quiet']);

      expect(gitRunner(folder)(['rev-parse', '--is-inside-work-tree'])?.trim()).toBe('true');
    } finally {
      fs.rmSync(folder, { recursive: true, force: true });
    }
  });

  it('gives null where git fails, rather than throwing', () => {
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'git-run-'));
    try {
      expect(gitRunner(folder)(['rev-parse', 'HEAD'])).toBeNull();
    } finally {
      fs.rmSync(folder, { recursive: true, force: true });
    }
  });
});
