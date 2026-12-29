import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { choiceAt, choicesAmong, projectChoices } from '../../../../src/workspace/registry/applications/project-choices';
import { ProjectRegistry } from '../../../../src/workspace/registry/project-registry';

let home: string;
let file: string;

beforeEach(() => {
  home = fs.mkdtempSync(path.join(os.tmpdir(), 'semantic-cucumber-choices-'));
  file = path.join(home, 'projects.json');
});

afterEach(() => {
  fs.rmSync(home, { recursive: true, force: true });
});

function registered(folder: string, name: string, hour: number, withReport = true): string {
  const directory = path.join(home, folder);
  fs.mkdirSync(path.join(directory, 'reports'), { recursive: true });
  const report = path.join(directory, 'reports', 'semantic-report.html');
  if (withReport) fs.writeFileSync(report, '<html>');
  const at = new Date(Date.UTC(2026, 9, 5, hour));
  new ProjectRegistry(file).record({ path: directory, name, at, ...(withReport ? { run: { at, report } } : {}) });
  return directory;
}

describe('the address of a project', () => {
  const addressesOf = (...projects: readonly { path: string; name: string }[]) => choicesAmong(projects, undefined).map((choice) => choice.id);

  it('is its id when no other folder holds the same project', () => {
    expect(addressesOf({ path: '/a', name: '@semantic-cucumber/front-suite' }, { path: '/b', name: 'orders' })).toEqual(['semantic-cucumber-front-suite', 'orders']);
  });

  it('takes a short hash of its folder when two clones hold the same project, each its own', () => {
    const [work = '', exported = ''] = addressesOf({ path: '/work/orders', name: 'orders' }, { path: '/ia/orders', name: 'orders' });

    expect(work).toMatch(/^orders-[0-9a-f]{6}$/);
    expect(exported).toMatch(/^orders-[0-9a-f]{6}$/);
    expect(work).not.toBe(exported);
  });

  it('starts with the id of a scoped project, not with its name', () => {
    // '@acme/orders': leading @ dropped, '/' becomes a dash, then the six hex digits of the folder's hash.
    for (const address of addressesOf({ path: '/work/orders', name: '@acme/orders' }, { path: '/ia/orders', name: '@acme/orders' })) expect(address).toMatch(/^acme-orders-[0-9a-f]{6}$/);
  });
});

describe('the project an address leads to', () => {
  const clones = [
    { path: '/ia/orders', name: 'orders', lastRun: '2026-12-01T10:00:00.000Z' },
    { path: '/work/orders', name: 'orders', lastRun: '2026-12-20T10:00:00.000Z' },
    { path: '/new/orders', name: 'orders' },
  ];

  it('is the clone the address was written for', () => {
    const choices = choicesAmong(clones, undefined);

    for (const choice of choices) expect(choiceAt(choice.id, choices)?.path).toBe(choice.path);
  });

  it('stays the same when a second clone appears, or goes', () => {
    const address = choicesAmong(clones, undefined)[0]?.id ?? '';

    expect(choiceAt(address, choicesAmong([clones[0]!], undefined))?.path).toBe('/ia/orders');
  });

  it('is, of the clones of one project, the one played last when the address is the id they share', () => {
    expect(choiceAt('orders', choicesAmong(clones, undefined))?.path).toBe('/work/orders');
  });

  it('is none when nothing bears it', () => {
    expect(choiceAt('payments', choicesAmong(clones, undefined))).toBeUndefined();
  });
});

describe('the projects the title switches between', () => {
  it('lists the registry, the most recent first, the current one marked, its last report when still on disk', () => {
    const back = registered('back', 'orders', 8);
    const front = registered('front', 'storefront', 9, false);

    expect(projectChoices({ path: back, name: 'orders' }, { file, env: {} })).toEqual([
      { id: 'storefront', projectId: 'storefront', name: 'storefront', shownName: 'storefront', path: front, current: false },
      { id: 'orders', projectId: 'orders', name: 'orders', shownName: 'orders', path: back, report: path.join(back, 'reports', 'semantic-report.html'), lastRun: '2026-10-05T08:00:00.000Z', current: true },
    ]);
  });

  it('counts the current project before its first record', () => {
    registered('back', 'orders', 8);

    const choices = projectChoices({ path: path.join(home, 'new'), name: 'new-suite' }, { file, env: {} });

    expect(choices.map((choice) => [choice.name, choice.current])).toEqual([
      ['new-suite', true],
      ['orders', false],
    ]);
  });

  it('offers nothing for a lone project, nor once the registry is turned off', () => {
    const back = registered('back', 'orders', 8);
    expect(projectChoices({ path: back, name: 'orders' }, { file, env: {} })).toEqual([]);

    registered('front', 'storefront', 9);
    expect(projectChoices({ path: back, name: 'orders' }, { file, env: { SEMANTIC_CUCUMBER_NO_REGISTRY: '1' } })).toEqual([]);
  });
});
