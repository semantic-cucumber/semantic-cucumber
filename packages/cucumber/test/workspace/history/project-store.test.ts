import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ProjectStore, storeIdOf } from '../../../src/workspace/history/project-store';
import { migrateHistories } from '../../../src/workspace/history/store-migration';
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
    const files = { model: path.join(home, 'm.json'), run: path.join(home, 'r.json') };
    fs.writeFileSync(files.model, '{}');
    fs.writeFileSync(files.run, '[]');

    store.describe({ id: 'shop', name: '@demo/shop' });
    store.history.record('shop', snapshot({}, { branch: 'feat/x' }));
    store.keepLatest('shop', 'feat/x', files);

    expect(fs.readdirSync(path.join(home, 'projects', 'shop', 'history'))).toEqual(['feat-x.jsonl']);
    expect(fs.readdirSync(path.join(home, 'projects', 'shop', 'latest', 'feat-x')).sort()).toEqual(['at.json', 'model.json', 'run.json']);
    expect(store.latest('shop', 'feat/x')).toEqual({
      model: path.join(home, 'projects', 'shop', 'latest', 'feat-x', 'model.json'),
      run: path.join(home, 'projects', 'shop', 'latest', 'feat-x', 'run.json'),
      at: fs.statSync(files.run).mtime,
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

  it('dates the last run when it was played, not when its files were copied or cloned', () => {
    const store = new ProjectStore(path.join(home, 'machine'));
    const files = { model: path.join(home, 'm.json'), run: path.join(home, 'r.json') };
    fs.writeFileSync(files.model, '{}');
    fs.writeFileSync(files.run, '[]');
    fs.utimesSync(files.run, new Date('2026-10-07T20:34:00Z'), new Date('2026-10-07T20:34:00Z'));
    store.keepLatest('shop', 'main', files);
    const copy = new ProjectStore(path.join(home, 'clone'));

    copy.keepLatest('shop', 'main', store.latest('shop', 'main')!);
    fs.cpSync(store.root, path.join(home, 'cloned'), { recursive: true });

    expect(copy.latestOf('shop')?.at).toEqual(new Date('2026-10-07T20:34:00Z'));
    expect(new ProjectStore(path.join(home, 'cloned')).latestOf('shop')?.at).toEqual(new Date('2026-10-07T20:34:00Z'));
  });

  it('keeps the last run of each stack of a track apart: a narrow stack does not replace the default one', () => {
    const store = new ProjectStore(home);
    const kept = (content: string, at: string) => {
      const files = { model: path.join(home, `${content}.model.json`), run: path.join(home, `${content}.run.json`) };
      fs.writeFileSync(files.model, `{"of":"${content}"}`);
      fs.writeFileSync(files.run, '[]');
      fs.utimesSync(files.run, new Date(at), new Date(at));
      return files;
    };

    store.keepLatest('shop', 'main', kept('mysql', '2026-10-07T20:00:00Z'), 'mysql');
    store.keepLatest('shop', 'main', kept('postgres', '2026-10-07T21:00:00Z'), 'postgres');

    expect(fs.readFileSync(store.latest('shop', 'main', 'mysql')!.model, 'utf8')).toBe('{"of":"mysql"}');
    expect(fs.readFileSync(store.latestOf('shop', 'mysql')!.model, 'utf8')).toBe('{"of":"mysql"}');
    expect(fs.readFileSync(store.latestOf('shop')!.model, 'utf8')).toBe('{"of":"postgres"}');
    expect(store.keptStacks('shop', 'main')).toEqual(['mysql', 'postgres']);
  });

  it('reads a run kept before the stacks were told apart as the run of any stack', () => {
    const store = new ProjectStore(home);
    const files = { model: path.join(home, 'm.json'), run: path.join(home, 'r.json') };
    fs.writeFileSync(files.model, '{"of":"before"}');
    fs.writeFileSync(files.run, '[]');

    store.keepLatest('shop', 'main', files);

    expect(fs.readFileSync(store.latest('shop', 'main', 'mysql')!.model, 'utf8')).toBe('{"of":"before"}');
    expect(fs.readFileSync(store.latestOf('shop', 'mysql')!.model, 'utf8')).toBe('{"of":"before"}');
  });

  it('lists the projects it describes, skipping a folder without a readable description', () => {
    const store = new ProjectStore(home);
    store.describe({ id: 'shop', name: '@demo/shop', application: 'demo' });
    fs.mkdirSync(path.join(home, 'projects', 'broken'));
    fs.writeFileSync(path.join(home, 'projects', 'broken', 'project.json'), '{');

    expect(store.projects()).toEqual([{ id: 'shop', name: '@demo/shop', application: 'demo' }]);
  });
});

describe('the histories of 077 moved into the store', () => {
  function legacy(folder: string, lines: object[]): void {
    fs.mkdirSync(path.join(home, 'history', folder), { recursive: true });
    fs.writeFileSync(path.join(home, 'history', folder, 'main.jsonl'), lines.map((line) => `${JSON.stringify(line)}\n`).join(''));
  }

  it('go to the folder of the project’s name, two clones merged without doubling a measure, the old folders gone', () => {
    const shared = snapshot({ at: '2026-10-01T10:00:00.000Z' }, { commit: 'a1', branch: 'main' });
    legacy('orders-3f9a1c', [shared, snapshot({ at: '2026-10-02T10:00:00.000Z' }, { commit: 'b2', branch: 'main' })]);
    legacy('orders-0d4e5f', [shared]);
    const store = new ProjectStore(path.join(home, 'store'));

    migrateHistories(path.join(home, 'history'), store);

    expect(store.history.track('orders', 'main').map((point) => point.revision.commit)).toEqual(['a1', 'b2']);
    expect(fs.existsSync(path.join(home, 'history'))).toBe(false);
  });

  it('do nothing the second time', () => {
    legacy('shop-1a2b3c', [snapshot({}, { commit: 'a1', branch: 'main' })]);
    const store = new ProjectStore(path.join(home, 'store'));

    migrateHistories(path.join(home, 'history'), store);
    migrateHistories(path.join(home, 'history'), store);

    expect(store.history.track('shop', 'main')).toHaveLength(1);
  });
});

describe('the projects of the registry seeded into the store', () => {
  function registered(name: string, application?: string) {
    const folder = path.join(home, name);
    fs.mkdirSync(path.join(folder, 'reports'), { recursive: true });
    // In the order a run writes them: its run file, then the model it freezes.
    fs.writeFileSync(path.join(folder, 'reports', 'semantic-exec.json'), '[]');
    fs.writeFileSync(path.join(folder, 'reports', 'model.json'), `{"of":"${name}"}`);
    const written = new Date(Date.now() - 1000);
    fs.utimesSync(path.join(folder, 'reports', 'semantic-exec.json'), written, written);
    if (application !== undefined) fs.writeFileSync(path.join(folder, 'semantic-cucumber.json'), JSON.stringify({ application }));
    return { path: folder, name, model: path.join(folder, 'reports', 'model.json'), runFile: path.join(folder, 'reports', 'semantic-exec.json') };
  }

  it('describe each project and keep its last run under the branch checked out, before any new run', () => {
    const store = new ProjectStore(path.join(home, 'store'));

    seedStore(store, [registered('api', 'Acme'), { path: path.join(home, 'never'), name: 'never' }], () => 'main');

    expect(store.projects().map((project) => [project.name, project.application])).toEqual([
      ['api', 'Acme'],
      ['never', undefined],
    ]);
    expect(fs.readFileSync(store.latest('api', 'main')!.model, 'utf8')).toBe('{"of":"api"}');
  });

  it('keep no run that played part of the suite: the store keeps complete runs only', () => {
    const store = new ProjectStore(path.join(home, 'store'));
    const project = registered('api');
    const played = { scenarios: [{ key: 'a' }, { key: 'b' }], execution: { suitePlayed: 'part', byScenario: { a: {} } } };
    fs.writeFileSync(project.model, JSON.stringify(played));

    seedStore(store, [project], () => 'main');

    expect(store.latest('api', 'main')).toBeUndefined();
  });

  it('leave a project the store already knows as its runs left it', () => {
    const store = new ProjectStore(path.join(home, 'store'));
    store.describe({ id: 'api', name: 'api', application: 'Kept' });

    seedStore(store, [registered('api', 'Acme')], () => 'main');

    expect(store.projects()[0]?.application).toBe('Kept');
    expect(store.latest('api', 'main')).toBeUndefined();
  });
});
