import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { gitWithoutPrompt } from '../../../src/workspace/sharing/git-runner';
import { remoteHead } from '../../../src/workspace/sharing/hub-head';
import { scratch } from './hub-fixtures';

let root: string;
let marker: string;
let optionShaped: string;

beforeEach(() => {
  root = scratch();
  marker = path.join(root, 'marker');
  optionShaped = `--upload-pack=touch ${marker}; false #`;
});

afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true });
});

describe('an address shaped as an option of git, given to git all the same', () => {
  it('runs nothing when the page asks what the repository holds', () => {
    remoteHead(optionShaped, gitWithoutPrompt);
    expect(fs.existsSync(marker)).toBe(false);
  });
});
