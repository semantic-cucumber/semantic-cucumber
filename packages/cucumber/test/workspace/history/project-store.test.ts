import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { projectAtAnotherAddress } from '../../../src/workspace/registry/identity/copied-identity';
import { ProjectStore, storeIdOf } from '../../../src/workspace/history/project-store';
import { seedStore } from '../../../src/workspace/history/store-seeding';
import { snapshot } from './history-fixtures';

let home: string;

beforeEach(() => {
  home = fs.mkdtempSync(path.join(os.tmpdir(), 'store-'));
});

afterEach(() => {
  fs.rmSync(home, { recursive: true, force: true });
});

describe('the id of a project in a store', () => {
  it('is its name made safe for a URL, the same on every machine', () => {
    expect(storeIdOf('@demo-shop/orders')).toBe('demo-shop-orders');
    expect(storeIdOf('orders')).toBe('orders');
  });
});

describe('a store', () => {
  it('lays a project out in a folder of its own: its description, its history, the last run of each track', () => {
    const store = new ProjectStore(home);
    const files = { model: path.join(home, 'm.json'), at: new Date('2026-10-07T20:34:00Z') };
    fs.writeFileSync(files.model, '{}');

    store.describe({ id: 'shop', name: '@demo/shop' });
    store.history.record('shop', snapshot({}, { branch: 'feat/x' }));
    store.keepLatest('shop', 'feat/x', files);

    expect(fs.readdirSync(path.join(home, 'projects', 'shop', 'history'))).toEqual(['feat-x~79b4cc55.jsonl']);
    expect(fs.readdirSync(path.join(home, 'projects', 'shop', 'latest', 'feat-x~79b4cc55')).sort()).toEqual(['at.json', 'model.json']);
    expect(store.latest('shop', 'feat/x')).toEqual({
      model: path.join(home, 'projects', 'shop', 'latest', 'feat-x~79b4cc55', 'model.json'),
      at: new Date('2026-10-07T20:34:00Z'),
    });
    expect(store.latest('shop', 'main')).toBeUndefined();
  });

  it('keeps in the description of a project what a later version of the library added to it', () => {
    const store = new ProjectStore(home);
    store.describe({ id: 'shop', name: '@demo/shop', application: 'Marketplace' });
    const file = path.join(home, 'projects', 'shop', 'project.json');
    fs.writeFileSync(file, JSON.stringify({ ...JSON.parse(fs.readFileSync(file, 'utf8')), identity: 'gitlab.com/demo/shop' }));

    store.describe({ id: 'shop', name: '@demo/shop' });

    expect(JSON.parse(fs.readFileSync(file, 'utf8'))).toEqual({ id: 'shop', name: '@demo/shop', identity: 'gitlab.com/demo/shop' });
  });

  it('dates the last run when it was played, not when its model was copied or cloned', () => {
    const store = new ProjectStore(path.join(home, 'machine'));
    const files = { model: path.join(home, 'm.json'), at: new Date('2026-10-07T20:34:00Z') };
    fs.writeFileSync(files.model, '{}');
    store.keepLatest('shop', 'main', files);
    const copy = new ProjectStore(path.join(home, 'clone'));

    copy.keepLatest('shop', 'main', store.latest('shop', 'main')!);
    fs.cpSync(store.root, path.join(home, 'cloned'), { recursive: true });

    expect(copy.keptRuns('shop').mostRecent()?.at).toEqual(new Date('2026-10-07T20:34:00Z'));
    expect(new ProjectStore(path.join(home, 'cloned')).keptRuns('shop').mostRecent()?.at).toEqual(new Date('2026-10-07T20:34:00Z'));
  });

  it('keeps the last run of each stack of a track apart: a narrow stack does not replace the default one', () => {
    const store = new ProjectStore(home);
    const kept = (content: string, at: string) => {
      const files = { model: path.join(home, `${content}.model.json`), at: new Date(at) };
      fs.writeFileSync(files.model, `{"of":"${content}"}`);
      return files;
    };

    store.keepLatest('shop', 'main', kept('mysql', '2026-10-07T20:00:00Z'), 'mysql');
    store.keepLatest('shop', 'main', kept('postgres', '2026-10-07T21:00:00Z'), 'postgres');

    expect(fs.readFileSync(store.latest('shop', 'main', 'mysql')!.model, 'utf8')).toBe('{"of":"mysql"}');
    expect(fs.readFileSync(store.keptRuns('shop').mostRecent('mysql')!.model, 'utf8')).toBe('{"of":"mysql"}');
    expect(fs.readFileSync(store.keptRuns('shop').mostRecent()!.model, 'utf8')).toBe('{"of":"postgres"}');
    expect(store.keptRuns('shop').stacks('main')).toEqual(['mysql', 'postgres']);
  });

  it('reads a run kept before the stacks were told apart as the run of any stack', () => {
    const store = new ProjectStore(home);
    const files = { model: path.join(home, 'm.json'), at: new Date('2026-10-07T20:34:00Z') };
    fs.writeFileSync(files.model, '{"of":"before"}');

    store.keepLatest('shop', 'main', files);

    expect(fs.readFileSync(store.latest('shop', 'main', 'mysql')!.model, 'utf8')).toBe('{"of":"before"}');
    expect(fs.readFileSync(store.keptRuns('shop').mostRecent('mysql')!.model, 'utf8')).toBe('{"of":"before"}');
  });

  it('keeps the former last run whole when the copy of the new one is interrupted', () => {
    const store = new ProjectStore(home);
    const files = { model: path.join(home, 'm.json'), at: new Date('2026-10-07T20:34:00Z') };
    fs.writeFileSync(files.model, '{"of":"former"}');
    store.keepLatest('shop', 'main', files);
    fs.writeFileSync(files.model, '{"of":"next"}');
    vi.spyOn(fs, 'copyFileSync').mockImplementationOnce((_source, target) => {
      fs.writeFileSync(target, '{"of":"ne');
      throw new Error('interrupted');
    });

    expect(() => store.keepLatest('shop', 'main', files)).toThrow('interrupted');

    const { model } = store.latest('shop', 'main')!;
    expect(fs.readFileSync(model, 'utf8')).toBe('{"of":"former"}');
    expect(fs.readdirSync(path.dirname(model)).sort()).toEqual(['at.json', 'model.json']);
  });

  describe('where the code of a project comes from', () => {
    const ORDERS = { roots: ['r1'], repository: 'git@example.com:shop/orders.git', pathInRepository: '' };
    const originAfter = (former: object, next: object) => {
      const store = new ProjectStore(fs.mkdtempSync(path.join(home, 'store-')));
      store.describe({ id: 'shop', name: 'shop', ...former });
      store.describe({ id: 'shop', name: 'shop', ...next });
      const { id: _id, name: _name, ...origin } = store.projects()[0]!;
      return origin;
    };

    it.each([
      ['a folder without git', {}],
      ['a copy with a history of its own and no address', { roots: ['r2'], pathInRepository: '' }],
      ['a shallow clone of another address', { repository: 'git@example.com:shop/billing.git', pathInRepository: '' }],
    ])('stays as it was known after a run in %s: nothing proves it is the same', (_case, next) => {
      expect(originAfter(ORDERS, next)).toEqual(ORDERS);
    });

    it('is learnt when nothing was known, and stays when a run comes from an address nobody said is its own', () => {
      expect(originAfter({}, ORDERS)).toEqual(ORDERS);
      expect(originAfter(ORDERS, { ...ORDERS, repository: 'git@github.com:shop/orders.git' })).toEqual(ORDERS);
    });

    it('follows a repository that moved once its address is accepted, the former one kept', () => {
      const store = new ProjectStore(home);
      const moved = { ...ORDERS, repository: 'git@github.com:shop/orders.git' };
      store.describe({ id: 'shop', name: 'shop', ...ORDERS });

      store.acceptOrigin('shop', { repository: moved.repository });
      store.describe({ id: 'shop', name: 'shop', ...moved });

      expect(store.projects()).toEqual([{ id: 'shop', name: 'shop', ...moved, formerAddresses: [ORDERS.repository] }]);
    });
  });

  it('keeps apart two projects without an address to compare whose first commits never meet, until a person says they are one', () => {
    const store = new ProjectStore(path.join(home, 'store'));
    store.describe({ id: 'shop', name: 'shop', roots: ['r1'] });
    const copy = { path: path.join(home, 'shop'), name: 'shop' };
    const elsewhere = { roots: ['r2'], repository: 'git@example.com:shop/billing.git' };

    expect(projectAtAnotherAddress(store, copy, () => ({ roots: ['r1'], repository: 'git@example.com:shop/orders.git' }))).toBeUndefined();
    expect(projectAtAnotherAddress(store, copy, () => ({ roots: ['r2'] }))).toMatchObject({ id: 'shop' });
    expect(projectAtAnotherAddress(store, copy, () => elsewhere)).toMatchObject({ id: 'shop' });

    store.acceptOrigin('shop', elsewhere);

    expect(projectAtAnotherAddress(store, copy, () => elsewhere)).toBeUndefined();
    expect(projectAtAnotherAddress(store, copy, () => ({ roots: ['r2'] }))).toBeUndefined();
  });

  it('keeps apart two suites of one repository under one id, until a person says the folder of one moved', () => {
    const store = new ProjectStore(path.join(home, 'store'));
    const address = 'git@example.com:shop/app.git';
    store.describe({ id: 'shop', name: 'back', repository: address, pathInRepository: 'back' });
    const copy = { path: path.join(home, 'shop'), name: 'shop' };
    const [back, front, moved] = [{ repository: address, pathInRepository: 'back' }, { repository: address, pathInRepository: 'front' }, { repository: address, pathInRepository: 'server' }];

    expect(projectAtAnotherAddress(store, copy, () => back)).toBeUndefined();
    expect(projectAtAnotherAddress(store, copy, () => ({ repository: address }))).toBeUndefined();
    expect(projectAtAnotherAddress(store, copy, () => front)).toMatchObject({ id: 'shop' });
    expect(projectAtAnotherAddress(store, copy, () => moved)).toMatchObject({ id: 'shop' });

    store.acceptOrigin('shop', moved);
    store.describe({ id: 'shop', name: 'back', ...moved });

    expect([moved, back].map((origin) => projectAtAnotherAddress(store, copy, () => origin))).toEqual([undefined, undefined]);
    expect(projectAtAnotherAddress(store, copy, () => front)).toMatchObject({ id: 'shop' });
  });

  it('keeps every address a person accepted for a project known without one, one after the other', () => {
    const store = new ProjectStore(path.join(home, 'store'));
    store.describe({ id: 'shop', name: 'shop', roots: ['r1'] });
    const [first, second] = [{ roots: ['r2'], repository: 'git@example.com:shop/b.git' }, { roots: ['r3'], repository: 'git@example.com:shop/c.git' }];

    store.acceptOrigin('shop', first);
    store.acceptOrigin('shop', second);

    const copy = { path: path.join(home, 'shop'), name: 'shop' };
    expect([first, second].map((origin) => projectAtAnotherAddress(store, copy, () => origin))).toEqual([undefined, undefined]);
  });

  it.each(['', '.', '..', '../projects', 'shop/history', '../../elsewhere'])('deletes nothing for an id that names no project of it: %j', (id) => {
    const store = new ProjectStore(path.join(home, 'store'));
    store.describe({ id: 'shop', name: 'shop' });

    expect(() => store.deleteProject(id, () => false)).toThrow('names no project');
  });

  it('lists the projects it describes, skipping a folder without a readable description', () => {
    const store = new ProjectStore(home);
    store.describe({ id: 'shop', name: '@demo/shop', application: 'demo' });
    fs.mkdirSync(path.join(home, 'projects', 'broken'));
    fs.writeFileSync(path.join(home, 'projects', 'broken', 'project.json'), '{');

    expect(store.projects()).toEqual([{ id: 'shop', name: '@demo/shop', application: 'demo' }]);
  });
});

describe('the projects of the registry seeded into the store', () => {
  const ENDED_AT = new Date('2026-10-07T20:34:00Z');
  const modelOf = (name: string) => JSON.stringify({ of: name, execution: { summary: { endedAt: ENDED_AT.getTime() } } });

  const ON_MAIN = (args: readonly string[]): string | null =>
    (({ 'rev-parse --abbrev-ref HEAD': 'main\n', 'rev-parse --is-shallow-repository': 'false\n', 'rev-list --max-parents=0 HEAD': 'r1\n', 'remote get-url origin': 'git@example.com:acme/api.git\n' }) as Record<string, string>)[args.join(' ')] ?? null;

  function registered(name: string, application?: string) {
    const folder = path.join(home, name);
    fs.mkdirSync(path.join(folder, 'reports'), { recursive: true });
    fs.writeFileSync(path.join(folder, 'reports', 'model.json'), modelOf(name));
    if (application !== undefined) fs.writeFileSync(path.join(folder, 'semantic-cucumber.json'), JSON.stringify({ application }));
    return { path: folder, name, model: path.join(folder, 'reports', 'model.json') };
  }

  it('describe each project and keep its last run under the branch checked out, before any new run', () => {
    const store = new ProjectStore(path.join(home, 'store'));

    seedStore(store, [registered('api', 'Acme'), { path: path.join(home, 'never'), name: 'never' }], () => ON_MAIN);

    expect(store.projects().map((project) => [project.name, project.application])).toEqual([
      ['api', 'Acme'],
      ['never', undefined],
    ]);
    expect(fs.readFileSync(store.latest('api', 'main')!.model, 'utf8')).toBe(modelOf('api'));
    expect(store.latest('api', 'main')?.at).toEqual(ENDED_AT);
  });

  it('describe a scoped project under its id while keeping its name, and keep its last run under that id', () => {
    const store = new ProjectStore(path.join(home, 'store'));

    seedStore(store, [registered('@acme/api')], () => ON_MAIN);

    // '@acme/api': leading @ dropped, '/' becomes a dash.
    expect(store.projects().map((project) => ({ id: project.id, name: project.name }))).toEqual([{ id: 'acme-api', name: '@acme/api' }]);
    expect(fs.readFileSync(store.latest('acme-api', 'main')!.model, 'utf8')).toBe(modelOf('@acme/api'));
  });

  it('describe where the code of a project comes from, by which init recognises another clone of it', () => {
    const store = new ProjectStore(path.join(home, 'store'));

    seedStore(store, [registered('@acme/api')], () => ON_MAIN);

    expect(store.projects()).toMatchObject([{ packageName: '@acme/api', roots: ['r1'], repository: 'git@example.com:acme/api.git' }]);
  });

  it('keep no run whose model a later version wrote', () => {
    const store = new ProjectStore(path.join(home, 'store'));
    const project = registered('api');
    fs.writeFileSync(project.model, '{"format":99}');

    seedStore(store, [project], () => ON_MAIN);

    expect(store.latest('api', 'main')).toBeUndefined();
    expect(store.projects().map(({ name }) => name)).toEqual(['api']);
  });

  it('keep no run that played part of the suite: the store keeps complete runs only', () => {
    const store = new ProjectStore(path.join(home, 'store'));
    const project = registered('api');
    const played = { scenarios: [{ key: 'a' }, { key: 'b' }], execution: { suitePlayed: 'part', summary: { endedAt: ENDED_AT.getTime() }, byScenario: { a: {} } } };
    fs.writeFileSync(project.model, JSON.stringify(played));

    seedStore(store, [project], () => ON_MAIN);

    expect(store.latest('api', 'main')).toBeUndefined();
  });

  it('keep nothing of a model that holds no run, the analysis alone', () => {
    const store = new ProjectStore(path.join(home, 'store'));
    const project = registered('api');
    fs.writeFileSync(project.model, JSON.stringify({ scenarios: [], execution: null }));

    seedStore(store, [project], () => ON_MAIN);

    expect(store.latest('api', 'main')).toBeUndefined();
    expect(store.projects().map(({ name }) => name)).toEqual(['api']);
  });

  it('leave a project the store already knows as its runs left it', () => {
    const store = new ProjectStore(path.join(home, 'store'));
    store.describe({ id: 'api', name: 'api', application: 'Kept' });

    seedStore(store, [registered('api', 'Acme')], () => ON_MAIN);

    expect(store.projects()[0]?.application).toBe('Kept');
    expect(store.latest('api', 'main')).toBeUndefined();
  });
});
