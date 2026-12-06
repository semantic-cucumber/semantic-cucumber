import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { hashedProjectId, projectChoices, projectIds } from '../../../../src/workspace/registry/applications/project-choices';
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

describe('the id of a project in the URL', () => {
  it('is its name made safe for a URL when no other project bears it', () => {
    expect(projectIds([{ path: '/a', name: '@semantic-cucumber/front-suite' }, { path: '/b', name: 'orders' }])).toEqual(
      new Map([
        ['/a', 'semantic-cucumber-front-suite'],
        ['/b', 'orders'],
      ]),
    );
  });

  it('takes a short hash of its path when two clones share the name, each its own', () => {
    const ids = projectIds([{ path: '/work/orders', name: 'orders' }, { path: '/ia/orders', name: 'orders' }]);

    expect(ids.get('/work/orders')).toMatch(/^orders-[0-9a-f]{6}$/);
    expect(ids.get('/ia/orders')).toMatch(/^orders-[0-9a-f]{6}$/);
    expect(ids.get('/work/orders')).not.toBe(ids.get('/ia/orders'));
    expect(ids.get('/ia/orders')).toBe(hashedProjectId({ path: '/ia/orders', name: 'orders' }));
  });
});

describe('the projects the title switches between', () => {
  it('lists the registry, the most recent first, the current one marked, its last report when still on disk', () => {
    const back = registered('back', 'orders', 8);
    const front = registered('front', 'storefront', 9, false);

    expect(projectChoices({ path: back, name: 'orders' }, { file, env: {} })).toEqual([
      { id: 'storefront', name: 'storefront', path: front, current: false },
      { id: 'orders', name: 'orders', path: back, report: path.join(back, 'reports', 'semantic-report.html'), lastRun: '2026-10-05T08:00:00.000Z', current: true },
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
