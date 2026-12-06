import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { applicationGroups } from '../../../../src/workspace/registry/applications/application-groups';
import { declaredApplication, projectApplication } from '../../../../src/workspace/registry/applications/project-application';

const folders: string[] = [];

afterEach(() => {
  for (const folder of folders.splice(0)) fs.rmSync(folder, { recursive: true, force: true });
});

function projectWith(config: string | undefined): string {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'semantic-application-'));
  folders.push(folder);
  if (config !== undefined) fs.writeFileSync(path.join(folder, 'semantic-cucumber.json'), config);
  return folder;
}

describe('the application a project declares', () => {
  it('is the name its semantic-cucumber.json gives, trimmed', () => {
    expect(declaredApplication({ application: ' Marketplace ' })).toBe('Marketplace');
  });

  it('is none when the project declares none', () => {
    expect(declaredApplication({})).toBeUndefined();
  });

  it('refuses anything but a name, saying what it found', () => {
    expect(() => declaredApplication({ application: '' })).toThrow('semantic-cucumber.json: "application" is ""; expected the application\'s name, a non-empty string.');
    expect(() => declaredApplication({ application: 3 as unknown as string })).toThrow('"application" is 3');
  });

  it('is read from the project folder by the server', () => {
    expect(projectApplication(projectWith('{ "application": "demo-shop", "env": {} }'))).toBe('demo-shop');
    expect(projectApplication(projectWith(undefined))).toBeUndefined();
  });

  it('leaves a project ungrouped rather than the page broken when its file cannot be read', () => {
    expect(projectApplication(projectWith('{ "application": '))).toBeUndefined();
    expect(projectApplication(projectWith('{ "application": [] }'))).toBeUndefined();
  });
});

describe('the projects grouped by application', () => {
  const project = (name: string, application: string | undefined, lastRun?: string, current = false) => ({
    name,
    current,
    ...(application !== undefined ? { application } : {}),
    ...(lastRun !== undefined ? { lastRun } : {}),
  });

  it('puts the current project’s application first, the others by their latest run, the projects of none last', () => {
    const groups = applicationGroups([
      project('orders', 'demo-shop', '2026-10-06T19:20:00Z'),
      project('front-suite', undefined, '2026-10-07T08:00:00Z'),
      project('checkout', 'Marketplace', '2026-10-06T20:36:00Z'),
      project('notifications', 'demo-shop', '2026-10-05T16:12:00Z'),
      project('inventory', 'Warehouse', '2026-09-13T18:02:00Z', true),
      project('tutorial', undefined),
    ]);

    expect(groups.map((group) => [group.application, group.projects.map((member) => member.name)])).toEqual([
      ['Warehouse', ['inventory']],
      ['Marketplace', ['checkout']],
      ['demo-shop', ['orders', 'notifications']],
      [undefined, ['front-suite', 'tutorial']],
    ]);
  });

  it('puts the fronts of an application first, where its users come in, the others in their order', () => {
    const groups = applicationGroups([project('orders', 'demo-shop'), project('catalog', 'demo-shop'), { ...project('storefront', 'demo-shop'), front: true as const }]);

    expect(groups[0]?.projects.map((member) => member.name)).toEqual(['storefront', 'orders', 'catalog']);
  });

  it('makes one group of them all, without a name, when no project declares an application', () => {
    expect(applicationGroups([project('a', undefined), project('b', undefined)])).toEqual([{ projects: [project('a', undefined), project('b', undefined)] }]);
  });
});
