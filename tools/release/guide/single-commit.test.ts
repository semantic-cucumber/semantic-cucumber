import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { exportAsOneCommit } from './single-commit';

const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'single-commit-'));
afterAll(() => fs.rmSync(scratch, { recursive: true, force: true }));

function git(cwd: string, ...args: string[]): string {
  return execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
}

function sourceWithHistory(): string {
  const source = path.join(scratch, 'source');
  fs.mkdirSync(path.join(source, 'notes'), { recursive: true });
  git(source, 'init', '-q', '-b', 'main');
  const identity = ['-c', 'user.name=Someone', '-c', 'user.email=someone@work.example'];
  fs.writeFileSync(path.join(source, 'README.md'), 'first\n');
  git(source, 'add', '-A');
  git(source, ...identity, 'commit', '-q', '-m', 'first');
  fs.writeFileSync(path.join(source, 'README.md'), 'published\n');
  fs.writeFileSync(path.join(source, 'notes', 'draft.md'), 'kept private\n');
  fs.writeFileSync(path.join(source, 'yalc.lock'), '{}\n');
  git(source, 'add', '-A');
  git(source, ...identity, 'commit', '-q', '-m', 'second');
  fs.writeFileSync(path.join(source, 'README.md'), 'not committed\n');
  return source;
}

describe('a repository published as one commit', () => {
  const source = sourceWithHistory();
  const target = path.join(scratch, 'public');
  const files = exportAsOneCommit({
    source,
    target,
    excluded: ['notes', 'yalc.lock'],
    message: 'the extension 0.1.0',
    tag: 'v0.1.0',
    author: { name: 'Public Author', email: 'author@users.noreply.example' },
  });

  it('holds the last commit of the source, never a change left uncommitted, and nothing excluded', () => {
    expect(files).toEqual(['README.md']);
    expect(fs.readFileSync(path.join(target, 'README.md'), 'utf8')).toBe('published\n');
    expect(fs.existsSync(path.join(target, 'notes'))).toBe(false);
  });

  it('has a single commit, by the public author, tagged with the version, and none of the history of the source', () => {
    expect(git(target, 'log', '--format=%an <%ae>|%cn <%ce>|%s')).toBe('Public Author <author@users.noreply.example>|Public Author <author@users.noreply.example>|the extension 0.1.0');
    expect(git(target, 'tag', '--list')).toBe('v0.1.0');
    expect(git(target, 'log', '--all', '--format=%ae')).not.toContain('work.example');
  });

  it('refuses a folder that already holds something, outside a temporary one', () => {
    const occupied = path.join(os.homedir(), `.single-commit-test-${process.pid}`);
    fs.mkdirSync(occupied, { recursive: true });
    fs.writeFileSync(path.join(occupied, 'kept.txt'), 'x');
    try {
      expect(() => exportAsOneCommit({ source, target: occupied, excluded: [], message: 'm', tag: 't', author: { name: 'a', email: 'a@b.c' } })).toThrow(/not empty/);
      expect(fs.existsSync(path.join(occupied, 'kept.txt'))).toBe(true);
    } finally {
      fs.rmSync(occupied, { recursive: true, force: true });
    }
  });
});
