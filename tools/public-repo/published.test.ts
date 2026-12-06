import { execFileSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { describe, expect, it } from 'vitest';
import { PUBLISHED_PATHS } from './published';

const ROOT = path.resolve(__dirname, '../..');
const PRIVATE_TOOLS = ['tools/roadmap', 'tools/docs', 'tools/comment-pass', 'tools/word-guard'];
const DIGEST_LINE = /^\s*'[0-9a-f]{64}',\s*$/gm;

function publishedFiles(): string[] {
  return execFileSync('git', ['ls-files', '--', ...PUBLISHED_PATHS], { cwd: ROOT, encoding: 'utf8' }).split('\n').filter(Boolean);
}

describe('what the public repository holds', () => {
  it('holds the tools the packages build and test with, and none of the tools kept private', () => {
    const files = publishedFiles();

    expect(files).toContain('tools/release/cli.ts');
    expect(files.filter((file) => PRIVATE_TOOLS.some((folder) => file.startsWith(`${folder}/`)))).toEqual([]);
  });

  it('holds no list of word digests, since trying a word against them gives it back', () => {
    const lists = publishedFiles()
      .filter((file) => file.endsWith('.ts'))
      .filter((file) => (fs.readFileSync(path.join(ROOT, file), 'utf8').match(DIGEST_LINE) ?? []).length >= 5);

    expect(lists).toEqual([]);
  });
});
