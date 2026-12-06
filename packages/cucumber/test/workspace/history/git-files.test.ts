import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { checkedOutBranchOf, commitOfReference, knownBranchesOf } from '../../../src/workspace/history/git-files';
import { rememberedForkOf } from '../../../src/workspace/history/remembered-fork';

function repository(): string {
  const folder = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'checked-out-')));
  const git = (...args: string[]) => execFileSync('git', ['-C', folder, '-c', 'user.name=t', '-c', 'user.email=t@example.com', ...args], { stdio: 'ignore' });
  git('init', '-q', '-b', 'main');
  git('commit', '-q', '--allow-empty', '-m', 'start');
  git('checkout', '-q', '-b', 'feat/refund');
  return folder;
}

const git = (folder: string, ...args: string[]) => execFileSync('git', ['-C', folder, '-c', 'user.name=t', '-c', 'user.email=t@example.com', ...args], { encoding: 'utf8' }).trim();

describe('the commit a branch names', () => {
  it('is read from its loose reference, as git names it', () => {
    const root = repository();

    expect(commitOfReference(root, 'refs/heads/feat/refund')).toBe(git(root, 'rev-parse', 'feat/refund'));
  });

  it('is read from the packed references once git packed them, and in a worktree', () => {
    const root = repository();
    git(root, 'pack-refs', '--all');
    const worktree = path.join(fs.realpathSync(os.tmpdir()), `packed-${path.basename(root)}`);
    git(root, 'worktree', 'add', '-q', '-b', 'feat/ship', worktree);

    expect(commitOfReference(root, 'refs/heads/main')).toBe(git(root, 'rev-parse', 'main'));
    expect(commitOfReference(worktree, 'refs/heads/main')).toBe(git(root, 'rev-parse', 'main'));
  });
});

describe('the branches a repository knows', () => {
  it('are its own branches and those of its remotes, loose or packed, named without their remote', () => {
    const root = repository();
    git(root, 'branch', 'feat/packed');
    git(root, 'pack-refs', '--all');
    git(root, 'branch', 'feat/loose');
    git(root, 'update-ref', 'refs/remotes/origin/dev', 'main');
    git(root, 'symbolic-ref', 'refs/remotes/origin/HEAD', 'refs/remotes/origin/dev');

    expect([...knownBranchesOf(root)!].sort()).toEqual(['dev', 'feat/loose', 'feat/packed', 'feat/refund', 'main']);
  });

  it('are read from the repository a worktree belongs to', () => {
    const root = repository();
    const worktree = path.join(fs.realpathSync(os.tmpdir()), `known-${path.basename(root)}`);
    git(root, 'worktree', 'add', '-q', '-b', 'feat/ship', worktree);

    expect(knownBranchesOf(worktree)?.has('main')).toBe(true);
  });

  it('are none outside a repository', () => {
    expect(knownBranchesOf(fs.mkdtempSync(path.join(os.tmpdir(), 'no-repository-')))).toBeUndefined();
  });
});

describe('when a branch left main', () => {
  it('is the date of their merge base, asked again once a branch moved', () => {
    const root = repository();
    const dated = (date: string, ...args: string[]) => execFileSync('git', ['-C', root, '-c', 'user.name=t', '-c', 'user.email=t@example.com', ...args], { env: { ...process.env, GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date } });
    const left = new Date(git(root, 'show', '-s', '--format=%cI', 'main')).toISOString();

    expect(rememberedForkOf(root, 'feat/refund', 'main')).toBe(left);

    git(root, 'checkout', '-q', 'main');
    dated('2026-03-01T00:00:00Z', 'commit', '-q', '--allow-empty', '-m', 'later on main');
    git(root, 'checkout', '-q', 'feat/refund');
    dated('2026-03-02T00:00:00Z', 'rebase', '-q', 'main');

    expect(rememberedForkOf(root, 'feat/refund', 'main')).toBe('2026-03-01T00:00:00.000Z');
  });

  it('is none for a track that is no branch of the repository', () => {
    expect(rememberedForkOf(repository(), 'preprod', 'main')).toBeUndefined();
  });
});

describe('the branch a project has checked out', () => {
  it('is the branch of the repository holding its folder, as git names it', () => {
    const root = repository();
    fs.mkdirSync(path.join(root, 'test', 'integration'), { recursive: true });

    expect(checkedOutBranchOf(path.join(root, 'test', 'integration'))).toBe('feat/refund');
  });

  it('is read in a worktree too', () => {
    const root = repository();
    const worktree = path.join(fs.realpathSync(os.tmpdir()), `worktree-${path.basename(root)}`);
    execFileSync('git', ['-C', root, 'worktree', 'add', '-q', '-b', 'feat/ship', worktree], { stdio: 'ignore' });

    expect(checkedOutBranchOf(worktree)).toBe('feat/ship');
  });

  it('is none on a detached head, and outside a repository', () => {
    const root = repository();
    execFileSync('git', ['-C', root, 'checkout', '-q', '--detach'], { stdio: 'ignore' });

    expect(checkedOutBranchOf(root)).toBeUndefined();
    expect(checkedOutBranchOf(fs.mkdtempSync(path.join(os.tmpdir(), 'no-repository-')))).toBeUndefined();
  });
});
