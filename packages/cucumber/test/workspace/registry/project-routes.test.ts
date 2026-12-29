import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { CATALOGS, createTranslator } from '../../../src/i18n';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { hashedProjectId, type ProjectChoice } from '../../../src/workspace/registry/applications/project-choices';
import { resolveProjectRoute, withProjectRoutes } from '../../../src/workspace/registry/project-routes';

let home: string;
let choices: ProjectChoice[];

beforeEach(() => {
  home = fs.mkdtempSync(path.join(os.tmpdir(), 'semantic-cucumber-routes-'));
  const report = path.join(home, 'front.html');
  fs.writeFileSync(report, '<html>the front report</html>');
  choices = [
    { id: 'orders', name: 'orders', path: '/back', current: true },
    { id: 'storefront', name: 'storefront', path: '/front', report, current: false },
    { id: 'demo-shop', name: 'demo-shop', path: '/shop', current: false },
  ];
});

afterEach(() => {
  fs.rmSync(home, { recursive: true, force: true });
});

describe('the routes of the projects in a served report', () => {
  it('serves the current project live, its own views after its id', () => {
    expect(resolveProjectRoute('/projects/orders/', choices)).toEqual({ kind: 'current', route: '/' });
    expect(resolveProjectRoute('/projects/orders/execution', choices)).toEqual({ kind: 'current', route: '/execution' });
  });

  it('serves the current project live even when it has a report of its own, never that frozen file', () => {
    const withReport = choices.map((choice) => (choice.current ? { ...choice, report: path.join(home, 'front.html') } : choice));
    const render = withProjectRoutes((route) => `live ${route}`, () => withReport, createTranslator(CATALOGS.en, 'en'));

    expect(render('/projects/orders/execution')).toBe('live /execution');
  });

  it('accepts the id with the hash of the path, which a link may carry', () => {
    const hashed = hashedProjectId({ path: '/back', name: 'orders' });

    expect(resolveProjectRoute(`/projects/${hashed}/`, choices)).toEqual({ kind: 'current', route: '/' });
  });

  it('serves, of the clones of one project, the one played last when a link carries the id they share', () => {
    const clone = (folder: string, lastRun: string): ProjectChoice => ({ id: hashedProjectId({ path: folder, name: 'orders' }), name: 'orders', path: folder, lastRun, current: false });
    const clones = [clone('/exports/orders', '2026-12-01T10:00:00.000Z'), clone('/work/orders', '2026-12-20T10:00:00.000Z')];

    expect(resolveProjectRoute('/projects/orders/', clones)).toEqual({ kind: 'noReport', choice: clones[1] });
  });

  it('serves another project by the last report it wrote, and says so of one without', () => {
    const render = withProjectRoutes((route) => `live ${route}`, () => choices, createTranslator(CATALOGS.en, 'en'));

    expect(render('/projects/storefront/')).toBe('<html>the front report</html>');
    expect(render('/projects/demo-shop/')).toContain('demo-shop has no report yet');
    expect(render('/projects/nowhere/')).toContain('No project nowhere');
  });

  it('serves another project by the report of its run of reference when one is told, not the file its last run wrote', () => {
    const reportOf = (choice: ProjectChoice): string | undefined => (choice.id === 'storefront' ? '<html>its last complete run</html>' : undefined);
    const render = withProjectRoutes((route) => `live ${route}`, () => choices, createTranslator(CATALOGS.en, 'en'), () => '/', reportOf);

    expect(render('/projects/storefront/')).toBe('<html>its last complete run</html>');
  });

  it('shows the report of the current project at its address, as it does for any other, never the home page', () => {
    const render = withProjectRoutes((route) => `live ${route}`, () => choices, createTranslator(CATALOGS.en, 'en'), () => '/execution');

    expect(render('/projects/orders/')).toBe('live /execution');
    expect(render('/projects/orders/analyse')).toBe('live /analyse');
    expect(render('/')).toBe('live /');
  });

  it('leaves the routes outside /projects/ as they were', () => {
    const render = withProjectRoutes((route) => `live ${route}`, () => choices, createTranslator(CATALOGS.en, 'en'));

    expect(render('/')).toBe('live /');
    expect(render('/analyse')).toBe('live /analyse');
    expect(resolveProjectRoute('/run', choices)).toBeUndefined();
  });
});
