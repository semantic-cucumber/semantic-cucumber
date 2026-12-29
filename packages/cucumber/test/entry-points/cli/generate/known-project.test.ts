import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { GitRun } from '../../../../src/workspace/history/git-run';
import { knownBefore } from '../../../../src/entry-points/cli/generate/known-project';
import { ProjectStore } from '../../../../src/workspace/history/project-store';
import { ProjectRegistry } from '../../../../src/workspace/registry/project-registry';

let state: string;

beforeEach(() => {
  state = fs.mkdtempSync(path.join(os.tmpdir(), 'known-project-'));
});

afterEach(() => {
  fs.rmSync(state, { recursive: true, force: true });
});

const access = (env: NodeJS.ProcessEnv = {}) => ({ file: path.join(state, 'projects.json'), env });
const NO_GIT: GitRun = () => null;
const orders = { path: '/work/orders', name: '@shop/orders' };

/** Git in a clone of this address, at this place of the repository, whose history starts at this commit. */
const cloneOf = (address: string | null, place = '', root = 'r1'): GitRun => (args) => {
  const answers: Readonly<Record<string, string | null>> = { 'remote get-url origin': address, 'rev-parse --show-prefix': place, 'rev-parse --is-shallow-repository': 'false', 'rev-list --max-parents=0 HEAD': root };
  return answers[args.join(' ')] ?? null;
};
const kept = (...projects: Parameters<ProjectStore['describe']>[0][]) => projects.forEach((project) => new ProjectStore(path.join(state, 'store')).describe(project));
const candidatesOf = (git: GitRun, project = orders) => knownBefore(project, access(), git).candidates.map(({ id }) => id);

describe('what this machine knows of a project that declares no id', () => {
  it('tells whether it was played in this very folder', () => {
    const registry = new ProjectRegistry(access().file);
    const listed = { path: state, name: 'listed', at: new Date(0) };
    registry.record(listed);
    expect(knownBefore(listed, access(), NO_GIT).playedHere).toBe(false);

    registry.record({ ...listed, run: { at: new Date(0) } });

    expect(knownBefore(listed, access(), NO_GIT).playedHere).toBe(true);
    expect(knownBefore(listed, access({ SEMANTIC_CUCUMBER_NO_REGISTRY: '1' }), NO_GIT)).toEqual({ playedHere: false, candidates: [] });
  });

  it('recognises another clone of its repository, whatever its name and the way it was cloned', () => {
    kept({ id: 'k3v9x2mq4tza', name: 'Commandes', repository: 'git@example.com:shop/orders.git', pathInRepository: '' });

    expect(candidatesOf(cloneOf('https://example.com/shop/orders.git'))).toEqual(['k3v9x2mq4tza']);
    expect(candidatesOf(cloneOf('https://example.com/shop/billing.git'))).toEqual([]);
  });

  it('says a clone is proven where a namesake is not, and where the clone it knows lies', () => {
    new ProjectRegistry(access().file).record({ path: path.join(state, 'first'), name: 'commandes', at: new Date(0) });
    kept({ id: 'commandes', name: 'Commandes', roots: ['r1'], pathInRepository: '' }, { id: 'namesake', name: '@shop/orders' });

    expect(knownBefore(orders, access(), cloneOf(null)).candidates).toEqual([
      { id: 'commandes', name: 'Commandes', proven: true, folder: path.join(state, 'first') },
      { id: 'namesake', name: '@shop/orders', proven: false },
    ]);
  });

  it('tells the suites of one repository apart by their folders, though they bear one name', () => {
    kept({ id: 'one', name: '@shop/orders', roots: ['r1'], pathInRepository: 'apps/one' }, { id: 'two', name: '@shop/orders', roots: ['r1'], pathInRepository: 'apps/two' });

    expect(candidatesOf(cloneOf(null, 'apps/two'))).toEqual(['two']);
  });

  it('offers a namesake nothing tells from it after a clone, and never one of another repository', () => {
    kept(
      { id: 'namesake', name: 'Orders', packageName: '@shop/orders' },
      { id: 'elsewhere', name: '@shop/orders', roots: ['r9'], repository: 'git@example.com:other/orders.git', pathInRepository: '' },
      { id: 'clone', name: 'Commandes', roots: ['r1'], pathInRepository: '' },
      { id: 'billing', name: 'billing' },
    );

    expect(candidatesOf(cloneOf('git@example.com:shop/orders.git'))).toEqual(['clone', 'namesake']);
  });
});
