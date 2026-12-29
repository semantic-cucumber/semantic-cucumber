import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { gitRunner } from '../../../../src/workspace/history/git-run';
import { comparedRepositories, originOf } from '../../../../src/workspace/registry/identity/project-origin';

const SSH = { roots: ['r1'], repository: 'git@gitlab.com:shop/orders.git' };

describe('whether two clones come from one repository', () => {
  it.each([
    ['ssh and https', { repository: SSH.repository }, { repository: 'https://GitLab.com/shop/orders' }, 'same'],
    ['a fork', SSH, { roots: ['r1', 'r9'], repository: 'git@gitlab.com:me/orders.git' }, 'same'],
    ['a repository moved', SSH, { roots: ['r1'], repository: 'git@github.com:shop/orders.git' }, 'same'],
    ['a history written again at the same address', SSH, { ...SSH, roots: ['r2'] }, 'same'],
    ['another project', SSH, { roots: ['r2'], repository: 'git@gitlab.com:shop/billing.git' }, 'another'],
    ['another address, one of them a shallow clone', SSH, { repository: 'git@gitlab.com:shop/billing.git' }, 'unknown'],
    ['another history, one of them without an address', SSH, { roots: ['r2'] }, 'unknown'],
    ['nothing known', {}, SSH, 'unknown'],
  ])('%s', (_case, one, other, answer) => {
    expect(comparedRepositories(one, other)).toBe(answer);
    expect(comparedRepositories(other, one)).toBe(answer);
  });
});

describe('where a project comes from, as git tells it', () => {
  it('gives the first commit, and none in a shallow clone, whose history starts where it was cut', () => {
    const home = fs.mkdtempSync(path.join(os.tmpdir(), 'project-origin-'));
    const repository = path.join(home, 'shop');
    const git = (...args: string[]) => execFileSync('git', ['-C', repository, '-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { encoding: 'utf8' }).trim();
    fs.mkdirSync(path.join(repository, 'orders'), { recursive: true });
    fs.writeFileSync(path.join(repository, 'orders', 'a'), '');
    git('init', '--quiet');
    git('add', '.');
    git('commit', '--quiet', '-m', 'first');
    const first = git('rev-parse', 'HEAD');
    git('commit', '--quiet', '--allow-empty', '-m', 'second');
    execFileSync('git', ['clone', '--quiet', '--depth', '1', `file://${repository}`, path.join(home, 'shallow')]);

    expect(originOf(gitRunner(path.join(repository, 'orders')))).toEqual({ roots: [first], pathInRepository: 'orders' });
    expect(originOf(gitRunner(path.join(home, 'shallow'))).roots).toBeUndefined();
    expect(originOf(gitRunner(home))).toEqual({});
  });
});
