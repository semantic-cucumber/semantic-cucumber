import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import type { GitRun } from '../../../src/workspace/history/git-run';
import { machineStore, machineStoreIsNewer, recordRun, revisionOf } from '../../../src/workspace/history/run-history';
import { ProjectStore } from '../../../src/workspace/history/project-store';
import { frozenModel } from './history-fixtures';
import { ProjectRegistry } from '../../../src/workspace/registry/project-registry';

function machine(env: NodeJS.ProcessEnv = {}): { file: string; env: NodeJS.ProcessEnv } {
  return { file: path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'registry-')), 'projects.json'), env };
}

const repository = (answers: Record<string, string | null>): GitRun => (args) => answers[args.join(' ')] ?? null;

/** A project folder with a frozen model and a run file, as a run leaves them. */
function played(application?: string): { path: string; name: string; files: { model: string; run: string } } {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'shop-'));
  fs.mkdirSync(path.join(folder, 'reports'));
  fs.writeFileSync(path.join(folder, 'reports', 'shop.model.json'), '{"model":1}');
  fs.writeFileSync(path.join(folder, 'reports', 'semantic-exec.json'), '{"run":1}');
  if (application !== undefined) fs.writeFileSync(path.join(folder, 'semantic-cucumber.json'), JSON.stringify({ application }));
  return { path: folder, name: '@demo/shop', files: { model: path.join(folder, 'reports', 'shop.model.json'), run: path.join(folder, 'reports', 'semantic-exec.json') } };
}

const onMain = repository({ 'rev-parse HEAD': 'abc\n', 'rev-parse --abbrev-ref HEAD': 'main\n', 'status --porcelain': '', 'remote get-url origin': 'git@example.com:demo/shop.git\n' });

describe('a run kept in the store of this machine', () => {
  it('is kept beside the project registry, in the folder the project’s name gives — never its path', () => {
    const access = machine();
    const { files, ...project } = played('shop');

    recordRun({ project, model: frozenModel(), stack: '', files }, access, onMain);

    const folder = path.join(path.dirname(access.file), 'store', 'projects', 'demo-shop');
    expect(fs.readdirSync(folder).sort()).toEqual(['history', 'latest', 'project.json']);
    expect(machineStore(access)!.history.track('demo-shop', 'main')[0]).toMatchObject({ revision: { commit: 'abc', branch: 'main', dirty: false }, measuredBy: { kind: 'local' } });
  });

  it('is kept under the id the project declares, described by the name it chose', () => {
    const access = machine();
    const { files, ...project } = played();
    fs.writeFileSync(path.join(project.path, 'semantic-cucumber.json'), JSON.stringify({ project: { id: 'k3v9x2mq4tza', name: 'Commandes' } }));

    recordRun({ project, model: frozenModel(), stack: '', files }, access, onMain);

    const store = machineStore(access)!;
    expect(store.projects()).toMatchObject([{ id: 'k3v9x2mq4tza', name: 'Commandes' }]);
    expect(store.history.track('k3v9x2mq4tza', 'main')).toHaveLength(1);
  });

  it('gives no place in the store to a registered project whose file is being edited: its id is not known', () => {
    const access = machine();
    const { files, ...project } = played();
    new ProjectRegistry(access.file).record({ ...project, at: new Date(), run: { at: new Date(), report: path.join(project.path, 'reports', 'semantic-report.html'), model: files.model } });
    fs.writeFileSync(path.join(project.path, 'semantic-cucumber.json'), '{ "project": {');

    expect(machineStore(access)!.projects()).toEqual([]);
  });

  it('is kept under no guessed id when the file of the project gives none that can be read', () => {
    const access = machine();
    const { files, ...project } = played();
    fs.writeFileSync(path.join(project.path, 'semantic-cucumber.json'), JSON.stringify({ project: { id: 'shop 1' } }));

    expect(recordRun({ project, model: frozenModel(), stack: '', files }, access, onMain)).toBe('unknown-identity');

    expect(machineStore(access)!.projects()).toEqual([]);
  });

  it('keeps the first commits a full clone told when a shallow one runs after it', () => {
    const access = machine();
    const { files, ...project } = played();
    const full = repository({ 'rev-parse --abbrev-ref HEAD': 'main\n', 'rev-parse --is-shallow-repository': 'false\n', 'rev-list --max-parents=0 HEAD': 'r1\n', 'remote get-url origin': 'git@example.com:demo/shop.git\n' });
    recordRun({ project, model: frozenModel(), stack: '', files }, access, full);

    recordRun({ project, model: frozenModel(), stack: '', files }, access, onMain);

    expect(machineStore(access)!.projects()).toMatchObject([{ roots: ['r1'], packageName: '@demo/shop', repository: 'git@example.com:demo/shop.git' }]);
  });

  describe('in a project whose id is that of a project of another repository', () => {
    const cloneOf = (address: string, root: string) =>
      repository({ 'rev-parse --abbrev-ref HEAD': 'main\n', 'rev-parse --is-shallow-repository': 'false\n', 'rev-list --max-parents=0 HEAD': `${root}\n`, 'remote get-url origin': `${address}\n` });
    const copied = (declared: object) => {
      const { files, ...project } = played();
      fs.writeFileSync(path.join(project.path, 'semantic-cucumber.json'), JSON.stringify(declared));
      return { project, model: frozenModel(), stack: '', files };
    };
    const orders = { project: { id: 'k3v9x2mq4tza', name: 'Orders' } };

    it('is not kept: the file was copied, and the two histories would mix', () => {
      const access = machine();
      recordRun(copied(orders), access, cloneOf('git@example.com:shop/orders.git', 'r1'));

      expect(recordRun(copied({ project: { id: 'k3v9x2mq4tza', name: 'Billing' } }), access, cloneOf('git@example.com:shop/billing.git', 'r2'))).toBe('other-address');

      const store = machineStore(access)!;
      expect(store.projects()).toMatchObject([{ name: 'Orders', repository: 'git@example.com:shop/orders.git' }]);
      expect(store.history.track('k3v9x2mq4tza', 'main')).toHaveLength(1);
    });

    it('is not kept either for a fork, a shallow clone or a namesake that declares no id: only a person can tell', () => {
      const access = machine();
      const shallow = repository({ 'rev-parse --abbrev-ref HEAD': 'main\n', 'rev-parse --is-shallow-repository': 'true\n', 'remote get-url origin': 'git@example.com:shop/billing.git\n' });
      recordRun(copied(orders), access, cloneOf('git@example.com:shop/orders.git', 'r1'));
      recordRun(copied({}), access, cloneOf('git@example.com:shop/orders.git', 'r1'));

      expect(recordRun(copied(orders), access, cloneOf('git@example.com:me/orders.git', 'r1'))).toBe('other-address');
      expect(recordRun(copied(orders), access, shallow)).toBe('other-address');
      expect(recordRun(copied({}), access, cloneOf('git@example.com:shop/billing.git', 'r2'))).toBe('other-address');
    });

    it('is kept once a person said that the address is that of the same project', () => {
      const access = machine();
      recordRun(copied(orders), access, cloneOf('git@example.com:shop/orders.git', 'r1'));
      machineStore(access)!.acceptOrigin('k3v9x2mq4tza', { repository: 'git@example.com:moved/orders.git' });

      expect(recordRun(copied(orders), access, cloneOf('git@example.com:moved/orders.git', 'r1'))).toBeUndefined();
      expect(recordRun(copied(orders), access, cloneOf('git@example.com:shop/orders.git', 'r1'))).toBeUndefined();
    });
  });

  // macOS renames a machine after the network it joins: named after it, its curve started again with each one.
  it('is measured by this machine, whatever its host name, which it never tells', () => {
    const access = machine();
    const { files, ...project } = played();
    const hostname = vi.spyOn(os, 'hostname');
    for (const [name, commit] of [['alice-laptop.lan', 'abc'], ['alice-laptop.home', 'def']] as const) {
      hostname.mockReturnValue(name);
      recordRun({ project, model: frozenModel(), stack: '', files }, access, repository({ 'rev-parse HEAD': `${commit}\n`, 'rev-parse --abbrev-ref HEAD': 'main\n', 'status --porcelain': '' }));
    }
    hostname.mockRestore();

    const store = machineStore(access)!;
    const points = store.history.track('demo-shop', 'main');
    expect(points).toHaveLength(2);
    expect(new Set(points.map((point) => point.measuredBy.id)).size).toBe(1);
    expect(JSON.stringify(points)).not.toContain('alice-laptop');
  });

  it('says the run is not kept, never failing it, when the identity of the machine cannot be read', () => {
    const access = machine();
    const { files, ...project } = played();
    fs.mkdirSync(path.join(path.dirname(access.file), 'machine-id'), { recursive: true });

    expect(recordRun({ project, model: frozenModel(), stack: '', files }, access, onMain)).toBe('not-written');
  });

  // Its points count part of the suite, its curve says so.
  it('keeps the tags a stack plays when it plays part of the suite', () => {
    const access = machine();
    const { files, ...project } = played();

    recordRun({ project, model: frozenModel(), stack: 'postgres + rabbit', stackTags: '@migrated', files }, access, onMain);

    expect(machineStore(access)!.history.track('demo-shop', 'main')[0]).toMatchObject({ played: { stack: 'postgres + rabbit', tags: '@migrated' } });
  });

  it('keeps the model of its track alone, the last one only', () => {
    const access = machine();
    const { files, ...project } = played();

    recordRun({ project, model: frozenModel(), stack: '', files }, access, onMain);
    fs.writeFileSync(files.model, '{"model":2}');
    recordRun({ project, model: frozenModel(), stack: '', files }, access, onMain);

    const latest = machineStore(access)!.latest('demo-shop', 'main');
    expect(fs.readFileSync(latest!.model, 'utf8')).toBe('{"model":2}');
    expect(fs.readdirSync(path.dirname(latest!.model)).sort()).toEqual(['at.json', 'model.json']);
  });

  it('describes the stack its configuration plays by default, which a machine without its clone shows', () => {
    const access = machine();
    const { files, ...project } = played();
    fs.writeFileSync(path.join(project.path, 'semantic-cucumber.json'), JSON.stringify({ stacks: { full: { vars: {} }, narrow: { vars: {}, tags: '@narrow' } }, defaultStack: 'full' }));

    recordRun({ project, model: frozenModel(), stack: 'narrow', stackTags: '@narrow', files }, access, onMain);

    expect(machineStore(access)!.projects()[0]).toMatchObject({ defaultStack: 'full' });
  });

  it('describes the project: its name, the application its file declares, where its code lives', () => {
    const access = machine();
    const { files, ...project } = played('shop');

    recordRun({ project, model: frozenModel(), stack: '', files }, access, onMain);

    expect(machineStore(access)!.projects()).toEqual([{ id: 'demo-shop', name: '@demo/shop', packageName: '@demo/shop', application: 'shop', repository: 'git@example.com:demo/shop.git' }]);
  });

  it('describes where the project lies in its repository: with the repository, what tells it from a namesake', () => {
    const pathOf = (answers: Record<string, string | null>): unknown => {
      const access = machine();
      const { files, ...project } = played();
      recordRun({ project, model: frozenModel(), stack: '', files }, access, repository({ 'rev-parse HEAD': 'abc\n', 'status --porcelain': '', ...answers }));
      return (machineStore(access)!.projects()[0] as { pathInRepository?: string }).pathInRepository;
    };

    expect(pathOf({ 'rev-parse --show-prefix': 'apps/demo-shop/orders/\n' })).toBe('apps/demo-shop/orders');
    expect(pathOf({ 'rev-parse --show-prefix': '\n' })).toBe('');
    expect(pathOf({})).toBeUndefined();
  });

  it('is not kept for a project in a temporary folder, as the registry leaves it out', () => {
    const access = { ...machine(), temporaryRoots: [os.tmpdir()] };
    const { files, ...project } = played();

    recordRun({ project, model: frozenModel(), stack: '', files }, access, repository({}));

    expect(fs.existsSync(path.join(path.dirname(access.file), 'store'))).toBe(false);
  });

  it('is not kept once the registry is turned off', () => {
    const access = machine({ SEMANTIC_CUCUMBER_NO_REGISTRY: '1' });
    const { files, ...project } = played();

    recordRun({ project, model: frozenModel(), stack: '', files }, access, repository({}));

    expect(fs.existsSync(path.join(path.dirname(access.file), 'store'))).toBe(false);
  });

  it('never names the credentials a CI clone carries in its remote', () => {
    const access = machine();
    const { files, ...project } = played();
    const cloned = repository({ 'rev-parse HEAD': 'abc\n', 'status --porcelain': '', 'remote get-url origin': 'https://gitlab-ci-token:secret@gitlab.com/demo/shop.git\n' });

    recordRun({ project, model: frozenModel(), stack: '', files }, access, cloned);

    expect(machineStore(access)!.projects()[0]!.repository).toBe('https://gitlab.com/demo/shop.git');
  });

  it('names no folder of this machine as the repository of a project', () => {
    const access = machine();
    const { files, ...project } = played();

    recordRun({ project, model: frozenModel(), stack: '', files }, access, repository({ 'rev-parse HEAD': 'abc\n', 'status --porcelain': '', 'remote get-url origin': '/srv/git/shop.git\n' }));

    expect(machineStore(access)!.projects()[0]).not.toHaveProperty('repository');
  });

  it('never fails the run', () => {
    const access = { file: '/dev/null/projects.json', env: {} };
    const { files, ...project } = played();

    expect(() => recordRun({ project, model: frozenModel(), stack: '', files }, access, repository({}))).not.toThrow();
  });
});

describe('a run kept under CI, whose machine is thrown away', () => {
  const detached = repository({ 'rev-parse HEAD': 'abc\n', 'rev-parse --abbrev-ref HEAD': 'HEAD\n', 'status --porcelain': '' });
  const gitlab = { CI: 'true', CI_JOB_NAME: 'ti:orders', CI_COMMIT_REF_NAME: 'feat/refund' };

  it('is kept beside its reports, for the job to keep as an artifact — never in the registry', () => {
    const access = machine(gitlab);
    const { files, ...project } = played();

    recordRun({ project, model: frozenModel(), stack: '', files }, access, detached);

    expect(new ProjectStore(path.join(project.path, 'reports', 'store')).projects().map((stored) => stored.id)).toEqual(['demo-shop']);
    expect(fs.existsSync(path.join(path.dirname(access.file), 'store'))).toBe(false);
  });

  it('is kept beside its reports though the CI cloned the project in a temporary folder', () => {
    const access = { ...machine(gitlab), temporaryRoots: [os.tmpdir()] };
    const { files, ...project } = played();

    recordRun({ project, model: frozenModel(), stack: '', files }, access, detached);

    expect(new ProjectStore(path.join(project.path, 'reports', 'store')).projects().map((stored) => stored.id)).toEqual(['demo-shop']);
  });

  it('says it comes from the job, on the branch the CI built though git sees a detached HEAD', () => {
    const { files, ...project } = played();

    recordRun({ project, model: frozenModel(), stack: '', files }, machine(gitlab), detached);

    const kept = new ProjectStore(path.join(project.path, 'reports', 'store')).history.track('demo-shop', 'feat/refund');
    expect(kept[0]).toMatchObject({ revision: { commit: 'abc', branch: 'feat/refund' }, measuredBy: { kind: 'ci', id: 'ti:orders' } });
  });

  it('reads the branch of a GitHub pull request before the ref it merges into', () => {
    const { files, ...project } = played();

    recordRun({ project, model: frozenModel(), stack: '', files }, machine({ CI: 'true', GITHUB_JOB: 'tests', GITHUB_HEAD_REF: 'feat/refund', GITHUB_REF_NAME: '12/merge' }), detached);

    const kept = new ProjectStore(path.join(project.path, 'reports', 'store')).history.track('demo-shop', 'feat/refund');
    expect(kept[0]).toMatchObject({ measuredBy: { kind: 'ci', id: 'tests' } });
  });

});

describe('the commit a snapshot measures', () => {
  it('says the commit and what it brought, its branch, and whether the tree has changes', () => {
    expect(revisionOf(repository({ 'rev-parse HEAD': 'abc\n', 'log -1 --format=%s': 'Refund an order\n', 'rev-parse --abbrev-ref HEAD': 'feat/x\n', 'status --porcelain': ' M a.ts\n' }))).toEqual({ commit: 'abc', branch: 'feat/x', subject: 'Refund an order', dirty: true });
  });

  it('has no branch on a detached HEAD', () => {
    expect(revisionOf(repository({ 'rev-parse HEAD': 'abc\n', 'rev-parse --abbrev-ref HEAD': 'HEAD\n', 'status --porcelain': '' })).branch).toBeNull();
  });

  it('knows nothing outside a repository', () => {
    expect(revisionOf(repository({}))).toEqual({ commit: null, branch: null, dirty: false });
  });
});

describe('the store of this machine, opened', () => {
  it('knows the projects the registry knows, before any run', () => {
    const access = machine();
    const { files, ...project } = played();
    new ProjectRegistry(access.file).record({ ...project, at: new Date('2026-10-05T10:00:00Z') });

    expect(machineStore(access)!.projects()).toContainEqual(expect.objectContaining({ id: 'demo-shop', name: '@demo/shop' }));
  });
});

describe('a store of this machine written by a later version of the library', () => {
  const newerStore = (access: { file: string }): string => {
    const store = path.join(path.dirname(access.file), 'store');
    fs.mkdirSync(store, { recursive: true });
    fs.writeFileSync(path.join(store, 'format.json'), JSON.stringify({ format: 99 }));
    return store;
  };

  it('takes no run of this one, which says so: it would write the project where the later version no longer looks', () => {
    const access = machine();
    const store = newerStore(access);
    const { files, ...project } = played('shop');

    const kept = recordRun({ project, model: frozenModel(), stack: '', files }, access, onMain);

    expect(kept).toBe('newer-store');
    expect(fs.readdirSync(store)).toEqual(['format.json']);
  });

  it('is not opened: nothing is read from it, nothing moved into it', () => {
    const access = machine();
    const store = newerStore(access);

    expect(machineStore(access)).toBeUndefined();
    expect(fs.readdirSync(store)).toEqual(['format.json']);
  });

  it('is told to a command that plays its runs elsewhere, as a matrix does — never under CI nor with the registry off, which keep nothing there', () => {
    const access = machine();
    newerStore(access);

    expect(machineStoreIsNewer(access)).toBe(true);
    expect(machineStoreIsNewer({ ...access, env: { CI: 'true' } })).toBe(false);
    expect(machineStoreIsNewer({ ...access, env: { SEMANTIC_CUCUMBER_NO_REGISTRY: '1' } })).toBe(false);
    expect(machineStoreIsNewer(machine())).toBe(false);
  });

  it('is not written when a later version takes it over before the run ends', () => {
    const access = machine();
    const { files, ...project } = played('shop');
    const store = path.join(path.dirname(access.file), 'store');
    const takenOver = (args: readonly string[]): string | null => {
      fs.mkdirSync(store, { recursive: true });
      fs.writeFileSync(path.join(store, 'format.json'), JSON.stringify({ format: 99 }));
      return onMain(args);
    };

    expect(recordRun({ project, model: frozenModel(), stack: '', files }, access, takenOver)).toBe('newer-store');
  });

  it('says a run it could not write, and leaves the history without it', () => {
    const access = machine();
    const { files, ...project } = played('shop');
    vi.spyOn(fs, 'copyFileSync').mockImplementationOnce(() => {
      throw new Error('the disk is full');
    });

    expect(recordRun({ project, model: frozenModel(), stack: '', files }, access, onMain)).toBe('not-written');

    expect(machineStore(access)!.history.tracks('shop')).toEqual([]);
  });

  it('says nothing of a run it kept', () => {
    const access = machine();
    const { files, ...project } = played('shop');

    expect(recordRun({ project, model: frozenModel(), stack: '', files }, access, onMain)).toBeUndefined();
  });
});
