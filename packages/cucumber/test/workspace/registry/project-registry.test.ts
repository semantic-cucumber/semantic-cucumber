import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ProjectRegistry, withUse } from '../../../src/workspace/registry/project-registry';

let home: string;
let file: string;
let back: string;
let front: string;

beforeEach(() => {
  home = fs.mkdtempSync(path.join(os.tmpdir(), 'semantic-cucumber-registry-'));
  file = path.join(home, 'state', 'semantic-cucumber', 'projects.json');
  back = path.join(home, 'back');
  front = path.join(home, 'front');
  fs.mkdirSync(back);
  fs.mkdirSync(front);
});

afterEach(() => {
  fs.rmSync(home, { recursive: true, force: true });
});

const at = (iso: string): Date => new Date(iso);

describe('forgetting a project', () => {
  it('takes it out of the list, its folder untouched, the others kept', () => {
    const registry = new ProjectRegistry(file);
    registry.record({ path: back, name: 'back', at: at('2026-10-05T10:00:00Z') });
    registry.record({ path: front, name: 'front', at: at('2026-10-05T11:00:00Z') });

    expect(registry.forget(back)?.name).toBe('back');
    expect(registry.list().map((project) => project.name)).toEqual(['front']);
    expect(fs.existsSync(back)).toBe(true);
  });

  it('answers nothing for a project the registry does not hold', () => {
    expect(new ProjectRegistry(file).forget(back)).toBeUndefined();
  });

  it('puts a forgotten project back as it was, its last run included', () => {
    const registry = new ProjectRegistry(file);
    registry.record({ path: back, name: 'back', at: at('2026-10-05T10:00:00Z'), run: { at: at('2026-10-05T10:01:00Z'), report: 'r.html' } });
    const forgotten = registry.forget(back)!;

    registry.remember(forgotten);

    expect(registry.list()).toEqual([forgotten]);
  });

  it('keeps a use made since over the entry put back', () => {
    const registry = new ProjectRegistry(file);
    registry.record({ path: back, name: 'back', at: at('2026-10-05T10:00:00Z') });
    const forgotten = registry.forget(back)!;
    registry.record({ path: back, name: 'back', at: at('2026-10-06T10:00:00Z') });

    registry.remember(forgotten);

    expect(registry.list().map((project) => project.lastUsed)).toEqual(['2026-10-06T10:00:00.000Z']);
  });
});

describe('the registry of projects', () => {
  it('creates its folder and file on the first record, and lists the project', () => {
    new ProjectRegistry(file).record({ path: back, name: 'orders', at: at('2026-10-05T10:00:00Z') });

    expect(new ProjectRegistry(file).list()).toMatchObject([{ path: back, name: 'orders', lastUsed: '2026-10-05T10:00:00.000Z' }]);
  });

  it('keeps every project recorded one after the other, the most recently used first', () => {
    const registry = new ProjectRegistry(file);
    registry.record({ path: back, name: 'back', at: at('2026-10-05T10:00:00Z') });
    registry.record({ path: front, name: 'front', at: at('2026-10-05T11:00:00Z') });

    expect(registry.list().map((project) => project.name)).toEqual(['front', 'back']);
  });

  it('drops a project whose folder is gone, at the next reading', () => {
    const registry = new ProjectRegistry(file);
    registry.record({ path: back, name: 'back', at: at('2026-10-05T10:00:00Z') });
    registry.record({ path: front, name: 'front', at: at('2026-10-05T11:00:00Z') });
    fs.rmSync(front, { recursive: true });

    expect(registry.list().map((project) => project.name)).toEqual(['back']);
  });

  // An unplugged disk looks like a deleted folder: the next command elsewhere erased every project of the disk for good.
  it('keeps a project whose folder is missing through what is recorded meanwhile, and lists it as it was once it is back', () => {
    const registry = new ProjectRegistry(file);
    const unplugged = path.join(home, 'disk', 'billing');
    const launch = { path: unplugged, name: 'billing', root: unplugged, runFile: 'run.json', runArguments: [], node: 'node' };
    registry.record({ path: unplugged, name: 'billing', at: at('2026-10-05T10:00:00Z'), run: { at: at('2026-10-05T10:01:00Z'), report: 'r.html' }, launch });

    registry.record({ path: front, name: 'front', at: at('2026-10-05T11:00:00Z') });

    expect(registry.list().map((project) => project.name)).toEqual(['front']);
    expect(registry.missing().map((project) => project.name)).toEqual(['billing']);
    fs.mkdirSync(unplugged, { recursive: true });
    expect(registry.list()[1]).toMatchObject({ name: 'billing', lastRun: '2026-10-05T10:01:00.000Z', report: 'r.html', launch });
    expect(registry.missing()).toEqual([]);
  });

  it('reads an unreadable registry as empty, and the next record rewrites it whole', () => {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, '{ not json');
    const registry = new ProjectRegistry(file);

    expect(registry.list()).toEqual([]);
    registry.record({ path: back, name: 'back', at: at('2026-10-05T10:00:00Z') });
    expect(registry.list()).toHaveLength(1);
  });

  it('waits for another process holding the registry, then gives up rather than write over it', () => {
    fs.mkdirSync(`${file}.lock`, { recursive: true });
    const registry = new ProjectRegistry(file, { waitMs: 50, staleMs: 60_000 });

    expect(() => registry.record({ path: back, name: 'back', at: at('2026-10-05T10:00:00Z') })).toThrow(/lock/);
    expect(fs.existsSync(file)).toBe(false);
  });

  it('takes over a lock left by a process that died holding it', () => {
    fs.mkdirSync(`${file}.lock`, { recursive: true });
    const old = new Date(Date.now() - 60_000);
    fs.utimesSync(`${file}.lock`, old, old);
    const registry = new ProjectRegistry(file, { waitMs: 50, staleMs: 10_000 });

    registry.record({ path: back, name: 'back', at: at('2026-10-05T10:00:00Z') });

    expect(registry.list()).toHaveLength(1);
    expect(fs.existsSync(`${file}.lock`)).toBe(false);
  });
});

describe('a launch the registry cannot replay', () => {
  it('is dropped, the project kept', () => {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const project = { path: back, name: 'back', lastUsed: '2026-10-05T09:00:00.000Z' };
    fs.writeFileSync(file, JSON.stringify({ projects: [{ ...project, launch: { path: back, root: back } }] }));

    const [listed] = new ProjectRegistry(file).list();
    expect(listed).toMatchObject(project);
    expect(listed?.launch).toBeUndefined();
  });
});

describe('a command played in a registered project', () => {
  const run = { at: at('2026-10-05T09:00:00Z'), report: '/p/reports/semantic-report.html', model: '/p/reports/p.model.json' };
  const registered = withUse([], { path: '/p', name: 'p', at: at('2026-10-05T09:00:00Z'), run });

  it('dates the use and keeps the last run when it is not a run', () => {
    expect(withUse(registered, { path: '/p', name: 'p', at: at('2026-10-05T12:00:00Z') })).toEqual([
      { path: '/p', name: 'p', lastUsed: '2026-10-05T12:00:00.000Z', lastRun: '2026-10-05T09:00:00.000Z', report: run.report, model: run.model },
    ]);
  });

  it('replaces the former run with the new one, a model it did not write included', () => {
    const rerun = { at: at('2026-10-05T13:00:00Z'), report: run.report };

    expect(withUse(registered, { path: '/p', name: 'p', at: at('2026-10-05T13:00:01Z'), run: rerun })).toEqual([
      { path: '/p', name: 'p', lastUsed: '2026-10-05T13:00:01.000Z', lastRun: '2026-10-05T13:00:00.000Z', report: run.report },
    ]);
  });

  it('keeps how the project was last launched, until a command launches it otherwise', () => {
    const launch = { path: '/p', name: 'p', root: '/p/test', runFile: '/p/reports/semantic-exec.json', runArguments: [], node: '/usr/bin/node' };
    const launched = withUse(registered, { path: '/p', name: 'p', at: at('2026-10-05T10:00:00Z'), launch });
    const relaunch = { ...launch, runArguments: ['--root', '/p/other'] };

    expect(withUse(launched, { path: '/p', name: 'p', at: at('2026-10-05T11:00:00Z') })[0]?.launch).toEqual(launch);
    expect(withUse(launched, { path: '/p', name: 'p', at: at('2026-10-05T12:00:00Z'), launch: relaunch })[0]?.launch).toEqual(relaunch);
  });

  it('keeps the full run over a run of part of the suite, dating the use only', () => {
    const scenario = { at: at('2026-10-05T13:00:00Z'), report: '/p/reports/ide/semantic-report.html', model: '/p/reports/ide/p.model.json', partial: true };

    expect(withUse(registered, { path: '/p', name: 'p', at: at('2026-10-05T13:00:01Z'), run: scenario })).toEqual([
      { path: '/p', name: 'p', lastUsed: '2026-10-05T13:00:01.000Z', lastRun: '2026-10-05T09:00:00.000Z', report: run.report, model: run.model },
    ]);
  });

  it('keeps a run of part of the suite when the project had no run, until a full run replaces it', () => {
    const scenario = { at: at('2026-10-05T13:00:00Z'), report: '/p/reports/ide/semantic-report.html', model: '/p/reports/ide/p.model.json', partial: true };
    const first = withUse([], { path: '/p', name: 'p', at: at('2026-10-05T13:00:01Z'), run: scenario });

    expect(first[0]).toMatchObject({ lastRun: '2026-10-05T13:00:00.000Z', model: scenario.model });
    expect(withUse(first, { path: '/p', name: 'p', at: at('2026-10-05T14:00:01Z'), run: { ...run, at: at('2026-10-05T14:00:00Z') } })[0]).toMatchObject({ lastRun: '2026-10-05T14:00:00.000Z', model: run.model });
  });

  it('tells two clones of one repository apart by their path', () => {
    const clones = withUse(registered, { path: '/elsewhere/p', name: 'p', at: at('2026-10-05T12:00:00Z') });

    expect(clones.map((project) => project.path)).toEqual(['/p', '/elsewhere/p']);
  });
});

describe('the fronts an older registry never told', () => {
  it('are learnt once from the model each project kept, the projects told before and those without a model left alone', () => {
    const model = (name: string, front: boolean) => {
      const modelFile = path.join(home, `${name}.model.json`);
      fs.writeFileSync(modelFile, JSON.stringify(front ? { http: null, pages: [{ name: 'home' }] } : { http: { routes: [] }, pages: [] }));
      return modelFile;
    };
    const storefront = path.join(home, 'storefront');
    fs.mkdirSync(storefront);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const entry = (projectPath: string, extra: object) => ({ path: projectPath, name: path.basename(projectPath), lastUsed: '2026-10-05T09:00:00.000Z', ...extra });
    fs.writeFileSync(
      file,
      JSON.stringify({ projects: [entry(storefront, { model: model('storefront', true) }), entry(back, { model: model('back', false) }), entry(front, { model: model('front', false), front: true })] }),
    );
    const registry = new ProjectRegistry(file);

    registry.learnFronts();

    expect(Object.fromEntries(registry.list().map((project) => [project.name, project.front]))).toEqual({ storefront: true, back: false, front: true });
  });
});

describe('a grouping the user refused', () => {
  it('is kept by the paths of its projects, through the records of later runs', () => {
    const registry = new ProjectRegistry(file);
    registry.record({ path: back, name: 'back', at: at('2026-10-05T10:00:00Z') });

    registry.refuseGrouping([back, front]);
    registry.record({ path: front, name: 'front', at: at('2026-10-05T11:00:00Z') });
    registry.forget(back);

    expect(new ProjectRegistry(file).refusedGroupings()).toEqual([[back, front]]);
    expect(registry.list().map((project) => project.name)).toEqual(['front']);
  });

  it('is kept once, a refusal within one already kept adding nothing', () => {
    const registry = new ProjectRegistry(file);

    registry.refuseGrouping([back, front]);
    registry.refuseGrouping([front]);

    expect(registry.refusedGroupings()).toEqual([[back, front]]);
  });

  it('is kept beside an earlier one it only overlaps', () => {
    const registry = new ProjectRegistry(file);
    const catalog = path.join(home, 'catalog');

    registry.refuseGrouping([back, front]);
    registry.refuseGrouping([front, catalog]);

    expect(registry.refusedGroupings()).toEqual([
      [back, front],
      [front, catalog],
    ]);
  });

  it('is none in a registry that never refused one', () => {
    expect(new ProjectRegistry(file).refusedGroupings()).toEqual([]);
  });
});

describe('a registry written by a later version of the library', () => {
  const written = (content: object): string => {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify(content));
    return fs.readFileSync(file, 'utf8');
  };

  it('is neither read nor written: its entries are no longer what this version takes them for', () => {
    const later = written({ format: 3, projects: [{ path: back, name: 'back', lastUsed: '2026-10-05T10:00:00.000Z' }] });
    const registry = new ProjectRegistry(file);

    registry.record({ path: front, name: 'front', at: at('2026-10-05T11:00:00Z') });
    registry.forget(back);
    registry.refuseGrouping([back, front]);

    expect(registry.isNewer()).toBe(true);
    expect(registry.list()).toEqual([]);
    expect(fs.readFileSync(file, 'utf8')).toBe(later);
  });

  it('is not the registry this version writes, with or without its number', () => {
    written({ format: 1, projects: [{ path: back, name: 'back', lastUsed: '2026-10-05T10:00:00.000Z' }] });

    expect(new ProjectRegistry(file).isNewer()).toBe(false);
    expect(new ProjectRegistry(file).list().map((project) => project.name)).toEqual(['back']);
  });
});
