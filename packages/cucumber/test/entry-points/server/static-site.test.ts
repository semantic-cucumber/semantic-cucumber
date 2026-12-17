import fs from 'node:fs';
import path from 'node:path';
import { CATALOGS, createTranslator } from '../../../src/i18n';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { check } from '../../../src/model/check';
import { mergeProject } from '../../../src/workspace/sharing/store-merge';
import { buildReportModel } from '../../../src/model/judgements/project/model';
import { ProjectStore } from '../../../src/workspace/history/project-store';
import { STATIC_SITE_MARK } from '../../../src/report/shell/served/served-page';
import { asStaticPage, writeHubSite } from '../../../src/entry-points/server/static-site';
import { dictionaryAddress, dictionaryAt } from '../../../src/report/shell/translation/dictionary';
import { servedApartAt, serverPagesScriptAddress } from '../../../src/report/shell/served/served-apart';
import { scratch, storeWith } from '../../workspace/sharing/hub-fixtures';
import { snapshot } from '../../workspace/history/history-fixtures';

let root: string;

beforeEach(() => {
  root = scratch();
});

afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true });
});

const surroundings = { version: 'test', translate: createTranslator(CATALOGS.en, 'en'), locale: 'en' as const };

/** A clone of a repository of results holding these services of Marketplace, each with the model a real analysis froze. */
function repositoryOf(...services: string[]): string {
  const clone = path.join(root, 'clone');
  const hub = new ProjectStore(clone);
  for (const service of services) {
    mergeProject(storeWith(root, service, ['c1'], 'Marketplace'), hub, service);
    const project = path.join(root, `code-${service}`);
    fs.mkdirSync(path.join(project, 'features'), { recursive: true });
    fs.writeFileSync(path.join(project, 'features', 'a.feature'), `Feature: ${service}\n\n  Scenario: In ${service}\n    Given a step\n`);
    const model = path.join(project, 'model.json');
    fs.writeFileSync(model, JSON.stringify(buildReportModel(check({ root: project }), { project: service })));
    hub.keepLatest(service, 'main', { model, run: writeEmptyRun(project) });
  }
  return clone;
}

const read = (clone: string, file: string): string => fs.readFileSync(path.join(clone, 'public', file), 'utf8');

describe('the pages of a repository of results, exported for Pages', () => {
  it("opens on the application's home, and has each service's last report beside it", () => {
    const clone = repositoryOf('api', 'catalog');

    writeHubSite(clone, { kind: 'application', name: 'Marketplace' }, surroundings);

    expect(read(clone, 'index.html')).toContain('url=applications/Marketplace/');
    expect(read(clone, 'applications/Marketplace/index.html')).toContain(STATIC_SITE_MARK);
    expect(fs.existsSync(path.join(clone, 'public', 'projects', 'catalog', 'index.html'))).toBe(true);
  });

  it("leads from the rail to each service's home, as the server does, and from there to the report of each branch's run", () => {
    const clone = repositoryOf('api', 'catalog');

    writeHubSite(clone, { kind: 'application', name: 'Marketplace' }, surroundings);

    expect(read(clone, 'applications/Marketplace/index.html')).toContain('class="rail-project" href="../../projects/api/home.html"');
    const home = read(clone, 'projects/api/home.html');
    expect(home).toContain(STATIC_SITE_MARK);
    expect(home).toContain('class="tile branch-tile" href="../../projects/api/execution/main.html"');
    expect(fs.existsSync(path.join(clone, 'public', 'projects', 'api', 'execution', 'main.html'))).toBe(true);
    expect(home).not.toContain('id="runTile"');
  });

  it("keeps the rail and the project's bar on each report, as on the project's home", () => {
    const clone = repositoryOf('api', 'catalog');

    writeHubSite(clone, { kind: 'application', name: 'Marketplace' }, surroundings);

    for (const [file, up] of [['projects/api/index.html', '../../'], ['projects/api/execution/main.html', '../../../']] as const) {
      const report = read(clone, file);
      expect(report).toContain('<body class="with-rail">');
      expect(report).toContain(`class="rail-project" href="${up}projects/catalog/home.html"`);
      expect(report).toContain(`<a class="frame-title" href="${up}projects/api/home.html">api</a>`);
    }
  });

  it("opens a project's repository on its report, and leaves out the pages of a former export", () => {
    const clone = repositoryOf('api');
    fs.mkdirSync(path.join(clone, 'public', 'gone'), { recursive: true });

    writeHubSite(clone, { kind: 'project', name: 'api' }, surroundings);

    expect(read(clone, 'index.html')).toContain('url=projects/api/');
    expect(fs.existsSync(path.join(clone, 'public', 'applications'))).toBe(false);
    expect(fs.existsSync(path.join(clone, 'public', 'gone'))).toBe(false);
  });
});

describe('the runs of each branch, exported for Pages', () => {
  it('writes the report of each run kept for a branch and a stack, at the file its address names', () => {
    const clone = repositoryOf('api');
    const store = new ProjectStore(clone);
    const project = path.join(root, 'code-api-feature');
    fs.mkdirSync(path.join(project, 'features'), { recursive: true });
    fs.writeFileSync(path.join(project, 'features', 'a.feature'), 'Feature: api\n\n  Scenario: On the feature branch\n    Given a step\n');
    const model = path.join(project, 'model.json');
    fs.writeFileSync(model, JSON.stringify(buildReportModel(check({ root: project }), { project: 'api' })));
    store.history.record('api', snapshot({ at: '2026-11-05T10:00:00Z', stack: 'mysql' }, { branch: 'feat/x', commit: 'c9' }));
    store.keepLatest('api', 'feat/x', { model, run: writeEmptyRun(project) }, 'mysql');

    writeHubSite(clone, { kind: 'project', name: 'api' }, surroundings);

    const page = read(clone, 'projects/api/execution/feat-x/mysql.html');
    expect(page).toContain(STATIC_SITE_MARK);
    expect(page).toContain('On the feature branch');
  });
});

describe('the same data, exported again', () => {
  it('gives the same pages, wherever the clone lies and whenever its files were copied', () => {
    const first = repositoryOf('api', 'catalog');
    writeHubSite(first, { kind: 'application', name: 'Marketplace' }, surroundings);
    const second = path.join(root, 'elsewhere');
    fs.cpSync(first, second, { recursive: true });
    fs.rmSync(path.join(second, 'public'), { recursive: true });
    for (const service of ['api', 'catalog']) fs.utimesSync(path.join(second, 'projects', service, 'latest', 'main', 'run.json'), new Date(), new Date('2030-01-01T00:00:00Z'));

    writeHubSite(second, { kind: 'application', name: 'Marketplace' }, surroundings);

    for (const page of ['applications/Marketplace/index.html', 'projects/api/index.html']) expect(read(second, page)).toBe(read(first, page));
    expect(read(first, 'applications/Marketplace/index.html')).not.toContain(root);
  });
});

describe('a page of the server made to live below any path', () => {
  it('writes the dictionary of its language where its pages ask for it', () => {
    const clone = repositoryOf('api');

    writeHubSite(clone, { kind: 'application', name: 'Marketplace' }, { ...surroundings, locale: 'fr' });

    const address = dictionaryAddress('fr');
    expect(read(clone, address.slice(1))).toBe(dictionaryAt(address));
    expect(asStaticPage(`<script src="${address}"></script>`, '/applications/Marketplace/')).toContain(`src="../..${address}"`);
  });

  it("writes the components' script of its pages where they ask for it", () => {
    const clone = repositoryOf('api');

    writeHubSite(clone, { kind: 'application', name: 'Marketplace' }, surroundings);

    expect(read(clone, serverPagesScriptAddress().slice(1))).toBe(servedApartAt(serverPagesScriptAddress())?.body);
  });

  it('leads to its neighbours relatively, whatever its depth', () => {
    expect(asStaticPage('<a href="/projects/api/">', '/applications/Marketplace/')).toBe(`${STATIC_SITE_MARK}<a href="../../projects/api/">`);
    expect(asStaticPage('<iframe src="/x">', '/applications/Marketplace/service/0')).toContain('src="../../../x"');
    expect(asStaticPage('<a href="/">', '/')).toContain('href="./"');
  });

  it('leads to the file a route was written to, where the export names one', () => {
    const files = new Map([['/projects/api/home', 'projects/api/home.html']]);

    expect(asStaticPage('<a href="/projects/api/home">', '/applications/Marketplace/', files)).toContain('href="../../projects/api/home.html"');
  });

  it('carries the mark in its head, and leaves alone what is not one of its own addresses', () => {
    const page = asStaticPage('<html><head><title>t</title></head><a href="//cdn/x.js"><script>{"text":"<a href=\\"/inside\\">"}</script>', '/projects/api/');

    expect(page.startsWith(`<html><head>${STATIC_SITE_MARK}<title>`)).toBe(true);
    expect(page).toContain('href="//cdn/x.js"');
    expect(page).toContain('href=\\"/inside\\"');
  });
});

function writeEmptyRun(project: string): string {
  const run = path.join(project, 'run.json');
  fs.writeFileSync(run, '{}');
  return run;
}
