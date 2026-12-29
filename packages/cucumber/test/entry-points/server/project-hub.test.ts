import { writeFrozenModel } from '../../../src/model/facts/run/frozen-model';
import { writeRunFile } from '../../../src/model/facts/run/run-file';
import { persistedModelOf } from '../../../src/model/facts/run/persisted-model';
import { runFileOf } from '../../../src/model/facts/run/run-file';
import fs from 'node:fs';
import type { FrameBanner } from '../../../src/report/pages/run-report/frame/frame-view';
import os from 'node:os';
import path from 'node:path';
import { CATALOGS, createTranslator } from '../../../src/i18n';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { hashedProjectId, type KnownProject } from '../../../src/workspace/registry/applications/project-choices';
import { ProjectRegistry } from '../../../src/workspace/registry/project-registry';
import { ProjectHub } from '../../../src/entry-points/server/project-hub';
import { launchOf } from '../../../src/workspace/registry/project-launch';
import { ProjectStore, storeIdOf } from '../../../src/workspace/history/project-store';
import { check } from '../../../src/model/check';
import { buildReportModel, type ReportModelOptions } from '../../../src/model/judgements/project/model';
import { frozenFactsOf } from '../../../src/model/facts/run/frozen-model';
import { modelFileName } from '../../../src/configuration/project/reports-layout';
import { gitRunner } from '../../../src/workspace/history/git-run';
import { sourcesRevisionOf, suiteSourcesOf } from '../../../src/workspace/history/sources-revision';
import { snapshot } from '../../workspace/history/history-fixtures';
import { execFileSync } from 'node:child_process';
import { SETTINGS_ADDRESS } from '../../../src/report/pages/shared/rail/settings/settings-view';
import type { ProjectHomeView } from '../../../src/report/pages/project/project-home-view';
import type { ProjectPageFacts, ProjectPageView } from '../../../src/report/pages/project/project-page-view';
import type { ApplicationHomeView } from '../../../src/report/pages/application/home/application-home-view';
import type { RailEntry, RailView } from '../../../src/report/pages/shared/rail/rail-view';
import { inEnglish } from '../../report/pages/run-report/back/home/in-english';
import { textsInEnglish } from '../../report/texts-in-english';
import { localDateTime } from '../../../src/workspace/registry/local-date-time';
import { renderFromModel } from '../../../src/report/pages/run-report/document/render-report';
import { dictionaryAddress, dictionaryAt } from '../../../src/report/shell/translation/dictionary';
import { pageFactsIn } from '../../report/pages/run-report/document/page-facts-in';
import { servedApartAt, serverPagesScriptAddress } from '../../../src/report/shell/served/served-apart';
import { projectFolder } from './project-fixtures';

/** What a project's home shows, read from the view it was drawn from. */
function projectPageViewIn(page: string): ProjectPageView {
  return JSON.parse(/<script type="application\/json" data-view(?:="")? id="projectHomeView">([\s\S]*?)<\/script>/.exec(page)![1]!) as ProjectPageView;
}

function projectHomeViewIn(page: string): ProjectHomeView {
  return inEnglish(projectPageViewIn(page).home) as ProjectHomeView;
}

/** Where a project's page leads, and whether it joins a run going on, as its view carries them. */
function projectPageFactsIn(page: string): ProjectPageFacts {
  return projectPageViewIn(page).page;
}

/** The view of an application's desk, as its page embeds it. */
function applicationHomeScreenViewIn(page: string): { readonly home: unknown; readonly history: { readonly data: unknown } | null } | undefined {
  const desk = /<script type="application\/json" data-view id="deskView">([\s\S]*?)<\/script>/.exec(page)?.[1];
  return desk === undefined ? undefined : JSON.parse(desk);
}

/** The measures a page's History panel draws: in the view of the project's page, of its panel, or in the desk of an application's home. */
function historyDataIn(page: string): unknown {
  if (/id="projectHomeView"/.test(page)) return projectPageViewIn(page).history?.data;
  const view = /<script type="application\/json" data-view id="historyView">([\s\S]*?)<\/script>/.exec(page)?.[1];
  if (view !== undefined) return (JSON.parse(view) as { data: unknown }).data;
  return applicationHomeScreenViewIn(page)?.history?.data;
}

function applicationHomeViewIn(page: string): ApplicationHomeView {
  return textsInEnglish(applicationHomeScreenViewIn(page)!.home) as ApplicationHomeView;
}

/** The percent an application's home shows for the gauge of that name. */
function applicationGaugeOf(page: string, label: string): number | undefined {
  return applicationHomeViewIn(page).gauges.find((gauge) => (gauge.label as unknown) === label)?.percent;
}

/** The percent a project's home shows for the gauge of that name. */
function homeGaugeOf(page: string, label: string): number | undefined {
  const glance = projectHomeViewIn(page).glance;
  return glance?.kind === 'run' ? glance.gauges.find((gauge) => (gauge.label as unknown) === label)?.percent : undefined;
}

/** The projects a page's rail lists, read from the view it was drawn from. */
function railEntriesOf(page: string): RailEntry[] {
  const view = JSON.parse(/<script type="application\/json" data-view id="railView">([\s\S]*?)<\/script>/.exec(page)![1]!) as RailView;
  return (inEnglish(view) as RailView).groups.flatMap((group) => [...group.projects]);
}

let home: string;
let registered: KnownProject[];
const ran: string[] = [];

beforeEach(() => {
  home = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'semantic-cucumber-hub-')));
  registered = [];
  ran.length = 0;
});

afterEach(() => {
  fs.rmSync(home, { recursive: true, force: true });
});

function suite(folder: string): string {
  return projectFolder(home, folder);
}

function hub(run: (path: string) => Promise<boolean> = async (path) => (ran.push(path), true), store?: ProjectStore): ProjectHub {
  return new ProjectHub({
    ...(store !== undefined ? { store, backfillCommand: async (launch) => (ran.push(`backfill ${launch.path}`), true) } : {}),
    version: '1.2.0',
    registered: () => registered,
    settings: () => ({ file: '/conf/config.json', port: 4242 }),
    translate: createTranslator(CATALOGS.en, 'en'),
    locale: () => 'en',
    runnerOf: (launch) => ({ run: () => run(launch.path) }),
  });
}


/** The frame of a report as the server embeds it: what the page draws its banners from. */
function frameOf(page: string): { partialRun: unknown; sourcesChanged: unknown } {
  const embedded = /<script id="frameView" type="application\/json">(.*?)<\/script>/s.exec(page)?.[1];
  const banners = (JSON.parse(embedded ?? 'null') as { banners: FrameBanner[] }).banners;
  const partial = banners.find((banner) => banner.id === 'partialRunBanner');
  const sources = banners.find((banner) => banner.id === 'sourcesChangedBanner');
  return {
    partialRun: partial === undefined ? null : { played: partial.title.params?.played, total: partial.title.params?.total, complete: partial.link?.href ?? null },
    sourcesChanged: sources === undefined ? null : { analysis: sources.link?.href },
  };
}
describe('the one server', () => {
  // A launch the registry kept from an older version names the project folder, a classic suite beside.
  it('analyses the base of the integration tests of a launch that names the project folder', () => {
    const project = path.join(home, 'orders');
    for (const suiteFolder of ['integration', 'classic']) {
      fs.mkdirSync(path.join(project, 'test', suiteFolder, 'features'), { recursive: true });
      fs.writeFileSync(path.join(project, 'test', suiteFolder, 'features', 'cancel.feature'), `Feature: ${suiteFolder}\n\n  Scenario: Cancelled in ${suiteFolder}\n    Given a step\n`);
    }
    fs.writeFileSync(path.join(project, 'package.json'), JSON.stringify({ name: 'orders' }));
    const server = hub();
    const id = server.confide({ ...launchOf(project, { root: '.', rootGiven: false }), root: project });

    const page = server.render(`/projects/${id}/analyse`);

    expect(page).toContain('Cancelled in integration');
    expect(page).not.toContain('Cancelled in classic');
  });

  it('serves each confided project under its own path, live from its folder', () => {
    const server = hub();
    const back = server.confide(launchOf(suite('back'), { root: '.', rootGiven: false }));
    const front = server.confide(launchOf(suite('front'), { root: '.', rootGiven: false }));

    expect([back, front]).toEqual(['back', 'front']);
    expect(server.render('/projects/back/home')).toContain('Read the analysis report');
    expect(server.render('/projects/back/analyse')).toContain('In back');
    expect(server.render('/projects/front/')).toContain('In front');
  });

  // The report, served, keeps the rail of the server's home: switching projects is done there, not by a menu of its own.
  it('serves a report with the rail of the home, the current project marked', () => {
    const server = hub();
    server.confide(launchOf(suite('back'), { root: '.', rootGiven: false }));
    server.confide(launchOf(suite('front'), { root: '.', rootGiven: false }));

    const page = server.render('/projects/back/') ?? '';

    expect(page).toContain('<body class="with-rail">');
    expect(page).toMatch(/<aside class="rail"[^>]*>[\s\S]*aria-current="page"[^>]*>[\s\S]*?back/);
    expect(page).toContain('<a class="frame-title" href="/projects/back/home">back</a>');
    expect(server.render('/projects/back/home')).toContain('<header class="frame-bar"><a class="frame-title" href="/projects/back/home">back</a></header>');
  });

  it("draws, on a project's home, how its gauges moved, from the machine's history", () => {
    const back = suite('back');
    fs.mkdirSync(path.join(back, 'reports'));
    fs.writeFileSync(path.join(back, 'reports', 'semantic-exec.json'), '[]');
    fs.writeFileSync(path.join(back, 'reports', modelFileName('back')), JSON.stringify({ quality: { percent: 80 }, execution: { summary: { passed: 1, failed: 0, total: 1, durationMs: 10, endedAt: Date.now() } } }));
    const store = new ProjectStore(path.join(home, 'store'));
    const history = store.history;
    const day = 24 * 60 * 60 * 1000;
    for (const [daysAgo, semanticPercent] of [[5, 70], [1, 80]] as const) {
      history.record(storeIdOf('back'), snapshot({ at: new Date(Date.now() - daysAgo * day).toISOString(), measures: { scenarios: 1, semanticPercent } }, { commit: `c${daysAgo}`, branch: 'main' }));
    }
    const withHistory = hub(undefined, store);
    withHistory.confide(launchOf(back, { root: '.', rootGiven: false }));
    const without = hub();
    without.confide(launchOf(back, { root: '.', rootGiven: false }));

    expect(withHistory.render('/projects/back/home')).toMatch(/\+10 pts since [A-Z][a-z]+ \d+</);
    expect(without.render('/projects/back/home')).not.toContain('class="spark"');
  });

  it('keeps the address, the history and the last run of a project renamed, and shows its new name', () => {
    const back = suite('back');
    fs.mkdirSync(path.join(back, 'reports'));
    fs.writeFileSync(path.join(back, 'reports', 'semantic-exec.json'), '[]');
    fs.writeFileSync(path.join(back, 'reports', modelFileName('back')), JSON.stringify({ quality: { percent: 80 }, execution: { summary: { passed: 1, failed: 0, total: 1, durationMs: 10, endedAt: Date.now() } } }));
    const store = new ProjectStore(path.join(home, 'store'));
    const day = 24 * 60 * 60 * 1000;
    for (const [daysAgo, semanticPercent] of [[5, 70], [1, 80]] as const) {
      store.history.record('k3v9x2mq4tza', snapshot({ at: new Date(Date.now() - daysAgo * day).toISOString(), measures: { scenarios: 1, semanticPercent } }, { commit: `c${daysAgo}`, branch: 'main' }));
    }
    const server = hub(undefined, store);
    const named = (name: string) => fs.writeFileSync(path.join(back, 'semantic-cucumber.json'), JSON.stringify({ project: { id: 'k3v9x2mq4tza', name } }));
    named('Orders');
    server.confide(launchOf(back, { root: '.', rootGiven: false }));
    const address = '/projects/k3v9x2mq4tza/home';
    expect(server.render(address)).toContain('>Orders</a></header>');

    named('Commandes');

    expect(server.render(address)).toContain('>Commandes</a></header>');
    expect(server.render(address)).toMatch(/\+10 pts since [A-Z][a-z]+ \d+</);
    expect(projectHomeViewIn(server.render(address) ?? '').glance?.kind).toBe('run');
  });

  it('tells what changed between two points of a track, in sentences', () => {
    const back = suite('back');
    const store = new ProjectStore(path.join(home, 'store'));
    const history = store.history;
    const id = storeIdOf('back');
    history.record(id, snapshot({ at: '2026-10-01T10:00:00.000Z', measures: { scenarios: 10, semanticPercent: 50 } }, { commit: 'a', branch: 'main' }));
    history.record(id, snapshot({ at: '2026-10-05T10:00:00.000Z', measures: { scenarios: 13, semanticPercent: 50 } }, { commit: 'b', branch: 'main' }));
    const server = hub(undefined, store);
    server.confide(launchOf(back, { root: '.', rootGiven: false }));

    const answer = server.control('/__semantic-cucumber/history-changes/back', 'POST')?.(JSON.stringify({ from: { track: 'main', at: '2026-10-01T10:00:00.000Z' }, to: { track: 'main', at: '2026-10-05T10:00:00.000Z' } }));

    expect(JSON.parse(answer?.body ?? 'null')).toEqual([{ figure: '+3', title: 'Scenarios: 10 → 13', down: false }]);
    expect(server.render('/projects/back/home')).toBeDefined();
  });

  it("rebuilds a project's past from its page, once at a time, and tells where it stands", async () => {
    const back = suite('back');
    const server = hub(undefined, new ProjectStore(path.join(home, 'store')));
    server.confide(launchOf(back, { root: '.', rootGiven: false }));

    expect(server.render('/projects/back/home')).toContain('/__semantic-cucumber/history-backfill/back');
    expect(server.control('/__semantic-cucumber/history-backfill/back', 'GET')?.('').body).toBe(JSON.stringify({ state: 'idle', done: 0, total: 0 }));
    server.control('/__semantic-cucumber/history-backfill/back', 'POST')?.('');
    await Promise.resolve();

    expect(ran).toEqual([`backfill ${back}`]);
    expect(hub().control('/__semantic-cucumber/history-backfill/back', 'POST')?.('').status).toBe(404);
  });

  it("answers the user's settings to the panel of the rail, at the address it asks", () => {
    expect(hub().control(SETTINGS_ADDRESS, 'GET')?.('')).toEqual({ status: 200, body: JSON.stringify({ file: '/conf/config.json', port: 4242 }), contentType: 'application/json; charset=utf-8' });
  });

  it('answers the dictionary of a language at the address its pages ask, for the browser to keep', () => {
    const address = dictionaryAddress('fr');

    expect(hub().control(address, 'GET')?.('')).toEqual({ status: 200, body: dictionaryAt(address), contentType: 'text/javascript; charset=utf-8', cacheControl: 'public, max-age=31536000, immutable' });
    expect(hub().control(address.replace(/\.[0-9a-f]{12}\.js$/, '.000000000000.js'), 'GET')).toBeUndefined();
  });

  it("answers the components' script of its pages at its address, for the browser to keep", () => {
    const address = serverPagesScriptAddress();

    expect(hub().control(address, 'GET')?.('')).toEqual({ status: 200, body: servedApartAt(address)?.body, contentType: 'text/javascript; charset=utf-8', cacheControl: 'public, max-age=31536000, immutable' });
  });

  it('opens a log of the environment a failed run named, and no other file of the reports', () => {
    const server = hub();
    const back = suite('back');
    fs.mkdirSync(path.join(back, 'reports'));
    fs.writeFileSync(path.join(back, 'reports', 'env-start.log'), 'Port 4201 is already in use.\n');
    fs.writeFileSync(path.join(back, 'reports', 'semantic-exec.json'), '[]');
    server.confide(launchOf(back, { root: '.', rootGiven: false }));

    expect(projectPageFactsIn(server.render('/projects/back/home')).runLog).toBe('/__semantic-cucumber/run-log/back/');
    expect(server.control('/__semantic-cucumber/run-log/back/env-start.log', 'GET')?.('')).toEqual({ status: 200, body: 'Port 4201 is already in use.\n' });
    expect(server.control('/__semantic-cucumber/run-log/back/semantic-exec.json', 'GET')?.('').status).toBe(404);
    expect(server.control('/__semantic-cucumber/run-log/back/env.log', 'GET')?.('').status).toBe(404);
  });

  it('hands the page of a project the diagnosis of its sequence, read from its folder', () => {
    const server = hub();
    server.confide(launchOf(suite('back'), { root: '.', rootGiven: false }));

    expect(pageFactsIn(server.render('/projects/back/')).sequenceDiagnosis).toMatchObject({ stage: 'declare', packageFound: false });
  });

  it('declares the sequence trace of a project from its page, in the folder its reports go to', () => {
    const server = hub();
    const project = suite('back');
    server.confide(launchOf(project, { root: '.', rootGiven: false }));

    expect(pageFactsIn(server.render('/projects/back/')).sequenceDeclarationAddress).toBe('/__semantic-cucumber/sequence-trace/back');
    const answer = server.control('/__semantic-cucumber/sequence-trace/back', 'POST')?.('');

    expect(answer?.status).toBe(200);
    expect(JSON.parse(fs.readFileSync(path.join(project, 'semantic-cucumber.json'), 'utf8'))).toEqual({ sequenceTrace: 'reports/sequence.ndjson' });
    expect(server.render('/projects/back/')).toContain('"stage":"run"');
  });

  it('refuses to declare in a configuration that does not parse, naming the file', () => {
    const server = hub();
    const project = suite('back');
    server.confide(launchOf(project, { root: '.', rootGiven: false }));
    fs.writeFileSync(path.join(project, 'semantic-cucumber.json'), '{ broken');

    const answer = server.control('/__semantic-cucumber/sequence-trace/back', 'POST')?.('');

    expect(answer?.status).toBe(400);
    expect(answer?.body).toContain(path.join(project, 'semantic-cucumber.json'));
  });

  it('associates an API tag with a domain of a project from its page, in its semantic-cucumber.json', () => {
    const server = hub();
    const project = suite('back');
    server.confide(launchOf(project, { root: '.', rootGiven: false }));

    expect(pageFactsIn(server.render('/projects/back/')).domainTagsAddress).toBe('/__semantic-cucumber/domain-tags/back');
    const answer = server.control('/__semantic-cucumber/domain-tags/back', 'POST')?.(JSON.stringify({ domain: 'promotions', tag: 'summer-sale' }));

    expect(answer?.status).toBe(200);
    expect(JSON.parse(answer?.body ?? '{}')).toEqual({ file: path.join(project, 'semantic-cucumber.json'), outcome: 'created' });
    expect(JSON.parse(fs.readFileSync(path.join(project, 'semantic-cucumber.json'), 'utf8'))).toEqual({ domainTags: { promotions: ['summer-sale'] } });
  });

  it('refuses an association without a domain or a tag, and answers 404 for a project it does not hold', () => {
    const server = hub();
    server.confide(launchOf(suite('back'), { root: '.', rootGiven: false }));

    expect(server.control('/__semantic-cucumber/domain-tags/back', 'POST')?.(JSON.stringify({ domain: 'promotions' })).status).toBe(400);
    expect(server.control('/__semantic-cucumber/domain-tags/nowhere', 'POST')?.(JSON.stringify({ domain: 'a', tag: 'b' })).status).toBe(404);
  });

  it('answers 404 for a project it does not hold, and offers no declaration to a GET', () => {
    const server = hub();

    expect(server.control('/__semantic-cucumber/sequence-trace/nowhere', 'POST')?.('').status).toBe(404);
    expect(server.control('/__semantic-cucumber/sequence-trace/nowhere', 'GET')).toBeUndefined();
  });

  it('lists every project on its home page, the confided ones leading to their home', () => {
    const server = hub();
    server.confide(launchOf(suite('back'), { root: '.', rootGiven: false }));

    const page = server.render('/');

    expect(page).toContain('My projects');
    expect(page).toContain('href="/projects/back/home"');
  });

  it('serves a project of the registry it does not hold by the last report it wrote', () => {
    const report = path.join(home, 'shop.html');
    fs.writeFileSync(report, '<html>the shop report</html>');
    fs.mkdirSync(path.join(home, 'shop'));
    registered = [{ path: path.join(home, 'shop'), name: 'shop', report }];
    const server = hub();
    server.confide(launchOf(suite('back'), { root: '.', rootGiven: false }));

    expect(server.render('/projects/shop/')).toBe('<html>the shop report</html>');
    expect(server.render('/projects/nowhere/')).toContain('No project nowhere');
  });

  it('takes back a project of the registry from its last launch: a restarted server lost what was confided', async () => {
    const back = suite('back');
    registered = [{ path: back, name: 'back', launch: launchOf(back, { root: '.', rootGiven: false }) }];
    const server = hub();

    expect(server.render('/projects/back/home')).toContain('id="tiles"');
    expect(server.render('/')).toContain('href="/projects/back/home"');
    expect(server.runs('/projects/back')?.start()).toBe('started');
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(ran).toEqual([back]);
  });

  it('runs a project from its own page, through the runner of that project', async () => {
    const server = hub();
    const back = suite('back');
    server.confide(launchOf(back, { root: '.', rootGiven: false }));
    server.confide(launchOf(suite('front'), { root: '.', rootGiven: false }));

    expect(server.runs('/projects/back')?.start()).toBe('started');
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(ran).toEqual([back]);
    expect(server.runs('/projects/nowhere')).toBeUndefined();
  });

  it('opens the page of a project whose run goes on, on that run, and marks the project running in every list', async () => {
    const server = hub(() => new Promise<boolean>(() => undefined));
    server.confide(launchOf(suite('back'), { root: '.', rootGiven: false }));
    server.confide(launchOf(suite('front'), { root: '.', rootGiven: false }));

    server.runs('/projects/back')?.start();
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(projectPageFactsIn(server.render('/projects/back/home')).runningAtLoad).toBe(true);
    expect(projectPageFactsIn(server.render('/projects/front/home')).runningAtLoad).toBe(false);
    expect(railEntriesOf(server.render('/projects/front/home')).find((entry) => entry.name === 'back')).toMatchObject({ run: 'tests running…', running: true });
  });

  it('keeps the run button of a project confided again, as its own run does mid-run', () => {
    const server = hub();
    const launch = launchOf(suite('back'), { root: '.', rootGiven: false });
    server.confide(launch);
    const before = server.runs('/projects/back');

    server.confide(launch);

    expect(server.runs('/projects/back')).toBe(before);
  });

  it('tells a tab what makes it reload, and knows which project a tab shows', () => {
    let now = 0;
    const server = new ProjectHub(
      {
        version: '1.2.0',
        registered: () => [],
        settings: () => ({ file: '/conf/config.json', port: 4242 }),
        translate: createTranslator(CATALOGS.en, 'en'),
        locale: () => 'en',
        runnerOf: () => ({ run: async () => true }),
      },
      () => now,
    );
    const back = suite('back');
    server.confide(launchOf(back, { root: '.', rootGiven: false }));
    server.confide(launchOf(suite('front'), { root: '.', rootGiven: false }));

    expect(server.presence('/projects/back/analyse', 'page')).toEqual({ pid: process.pid, stamp: 0 });
    fs.mkdirSync(path.join(back, 'reports'));
    fs.writeFileSync(path.join(back, 'reports', 'semantic-exec.json'), '[]');
    expect(server.presence('/projects/back', 'page').stamp).toBeGreaterThan(0);
    expect(server.showing('back')).toBe(true);
    expect(server.showing('front')).toBe(false);
    now = 8000;
    expect(server.showing('back')).toBe(false);
  });

  it('counts as showing a project only a tab that may act on it: a command opens another', () => {
    const server = hub();
    server.confide(launchOf(suite('back'), { root: '.', rootGiven: false }));

    server.presence('/projects/back/');
    expect(server.showing('back')).toBe(false);
    server.presence('/projects/back/', 'page');
    expect(server.showing('back')).toBe(true);
  });

  it('names no project folder to a reader without the right of a command', () => {
    const server = hub();
    server.confide(launchOf(suite('back'), { root: '.', rootGiven: false }));

    for (const right of [undefined, 'page'] as const) expect(JSON.parse(server.control('/__semantic-cucumber', 'GET', right)?.('').body ?? '{}')).toMatchObject({ projects: [] });
  });

  it('tells who it is, and takes a project a command confides', () => {
    const server = hub();
    const back = suite('back');

    const answer = server.control('/__semantic-cucumber/projects', 'POST')?.(JSON.stringify(launchOf(back, { root: '.', rootGiven: false })));
    const identity = JSON.parse(server.control('/__semantic-cucumber', 'GET', 'command')?.('').body ?? '{}');

    expect(JSON.parse(answer?.body ?? '{}')).toEqual({ id: 'back' });
    expect(identity).toMatchObject({ product: 'semantic-cucumber', version: '1.2.0', projects: [back] });
    expect(server.control('/projects/back/', 'GET')).toBeUndefined();
  });

  it('takes nothing that is not a launch, answering 400', () => {
    const server = hub();
    const back = suite('back');
    const { runArguments: _arguments, ...withoutArguments } = launchOf(back, { root: '.', rootGiven: false });

    const answer = server.control('/__semantic-cucumber/projects', 'POST')?.(JSON.stringify({ ...withoutArguments, runArguments: [1] }));
    const identity = JSON.parse(server.control('/__semantic-cucumber', 'GET', 'command')?.('').body ?? '{}');

    expect(answer?.status).toBe(400);
    expect(identity.projects).toEqual([]);
  });
});

describe('projects arranged into an application from the rail', () => {
  const arrange = (server: ProjectHub, body: unknown) => server.control('/__semantic-cucumber/applications', 'POST')?.(JSON.stringify(body));

  it('writes the application in the files of the projects ticked, and says what it wrote', () => {
    const back = suite('back');
    const front = suite('front');
    registered = [
      { path: back, name: 'back' },
      { path: front, name: 'front' },
    ];

    const answer = arrange(hub(), { application: ' Acme ', members: ['back'] });

    expect(answer?.status).toBe(200);
    expect(JSON.parse(answer!.body as string)).toEqual({ written: [{ project: 'back', file: path.join(back, 'semantic-cucumber.json'), outcome: 'created', to: 'Acme' }] });
    expect(fs.readFileSync(path.join(back, 'semantic-cucumber.json'), 'utf8')).toBe('{\n  "application": "Acme"\n}\n');
    expect(fs.existsSync(path.join(front, 'semantic-cucumber.json'))).toBe(false);
  });

  it('refuses, writing nothing, a file it cannot change, and names the project', () => {
    const back = suite('back');
    const front = suite('front');
    fs.writeFileSync(path.join(front, 'semantic-cucumber.json'), '{ broken');
    registered = [
      { path: back, name: 'back' },
      { path: front, name: 'front' },
    ];

    const answer = arrange(hub(), { application: 'Acme', members: ['back', 'front'] });

    expect(answer?.status).toBe(409);
    expect(JSON.parse(answer!.body as string)).toEqual({ project: 'front', reason: 'semantic-cucumber.json left as it is: it is not valid JSON' });
    expect(fs.existsSync(path.join(back, 'semantic-cucumber.json'))).toBe(false);
  });

  it('asks for a name and the members', () => {
    expect(arrange(hub(), { application: '  ', members: [] })?.status).toBe(400);
    expect(arrange(hub(), { application: 'Acme' })?.status).toBe(400);
  });
});

describe("the grouping hint on a project's home", () => {
  it('offers to group the project with those it exchanges events with, and says nothing on a project that exchanges none', () => {
    const withModel = (folder: string, model: object): string => {
      const project = suite(folder);
      fs.mkdirSync(path.join(project, 'reports'));
      fs.writeFileSync(path.join(project, 'reports', modelFileName(folder)), JSON.stringify(model));
      return project;
    };
    const stock = withModel('stock', { emittedEvents: ['OrderConfirmed'], events: [] });
    const mail = withModel('mail', { emittedEvents: [], events: [{ id: 'OrderConfirmed', scenarios: 3 }] });
    const tool = withModel('tool', { emittedEvents: [], events: [] });
    registered = [stock, mail, tool].map((project) => ({ path: project, name: path.basename(project), report: path.join(project, 'reports', 'semantic-report.html') }));
    const server = hub();
    for (const project of [mail, tool]) server.confide(launchOf(project, { root: '.', rootGiven: false }));

    expect(server.render('/projects/mail/home')).toContain('id="groupingHint"');
    expect(server.render('/projects/mail/home')).toContain('OrderConfirmed');
    expect(server.render('/projects/tool/home')).not.toContain('id="groupingHint"');
  });

  it('offers it no more once refused, the answer kept in the registry of the machine', () => {
    const withModel = (folder: string, model: object): string => {
      const project = suite(folder);
      fs.mkdirSync(path.join(project, 'reports'));
      fs.writeFileSync(path.join(project, 'reports', modelFileName(folder)), JSON.stringify(model));
      return project;
    };
    const stock = withModel('stock', { emittedEvents: ['OrderConfirmed'], events: [] });
    const mail = withModel('mail', { emittedEvents: [], events: [{ id: 'OrderConfirmed', scenarios: 3 }] });
    const registry = new ProjectRegistry(path.join(home, 'projects.json'));
    for (const project of [stock, mail]) {
      const reports = path.join(project, 'reports');
      const at = new Date('2026-10-20T08:00:00Z');
      registry.record({ path: project, name: path.basename(project), at, run: { at, report: path.join(reports, 'semantic-report.html'), model: path.join(reports, modelFileName(path.basename(project))) } });
    }
    const server = (): ProjectHub =>
      new ProjectHub({
        version: '1.2.0',
        registered: () => registry.list(),
        registry: {
          forget: (projectPath) => registry.forget(projectPath),
          remember: (project) => registry.remember(project),
          isNewer: () => registry.isNewer(),
          refuseGrouping: (projectPaths) => registry.refuseGrouping(projectPaths),
          refusedGroupings: () => registry.refusedGroupings(),
        },
        settings: () => ({ file: '/conf/config.json', port: 4242 }),
        translate: createTranslator(CATALOGS.en, 'en'),
        locale: () => 'en',
        runnerOf: () => ({ run: async () => true }),
      });
    const first = server();
    expect(first.render('/')).toContain('id="groupingHint"');

    const answer = first.control('/__semantic-cucumber/applications/refused', 'POST')?.(JSON.stringify({ members: ['stock', 'mail'] }));

    expect(answer?.status ?? 200).toBe(200);
    expect(registry.refusedGroupings()).toEqual([[stock, mail]]);
    expect(server().render('/')).not.toContain('id="groupingHint"');
  });
});

describe('a run kept that this version cannot read', () => {
  const NEWER = 'A more recent version of semantic-cucumber wrote the last run kept here';

  function projectWithANewerRun(): string {
    const project = suite('orders');
    fs.writeFileSync(path.join(project, 'semantic-cucumber.json'), JSON.stringify({ application: 'Acme' }));
    fs.mkdirSync(path.join(project, 'reports'));
    fs.writeFileSync(path.join(project, 'reports', 'semantic-exec.json'), '{"version":99,"runs":[]}');
    fs.writeFileSync(path.join(project, 'reports', modelFileName('orders')), '{"format":99}');
    registered = [{ path: project, name: 'orders', report: path.join(project, 'reports', 'semantic-report.html') }];
    return project;
  }

  it('is told on its project, in place of its report, and on its application', () => {
    const project = projectWithANewerRun();
    const server = hub();
    const id = server.confide(launchOf(project, { root: '.', rootGiven: false }));

    expect(server.render(`/projects/${id}/home`)).toContain(NEWER);
    expect(server.render(`/projects/${id}/execution`)).toContain(NEWER);
    expect(server.render('/applications/Acme/')).toContain(NEWER);
  });

  it('names its service with the holes of the application, which lack what it plays', () => {
    projectWithANewerRun();

    expect(JSON.parse(hub().data('/applications/Acme/holes')!)).toMatchObject({ application: 'Acme', unread: ['orders'] });
  });
});

describe("an application's home on the server", () => {
  it('serves the projects that declare the application, and only them', () => {
    const back = suite('back');
    const front = suite('front');
    const tool = suite('tool');
    for (const project of [back, front]) fs.writeFileSync(path.join(project, 'semantic-cucumber.json'), JSON.stringify({ application: 'Acme' }));
    registered = [
      { path: back, name: 'back' },
      { path: front, name: 'front' },
      { path: tool, name: 'tool' },
    ];

    const page = hub().render('/applications/Acme/');

    const view = applicationHomeViewIn(page);
    expect(view.header.name).toBe('Acme');
    expect(view.services.rows.map((row) => row.name).sort()).toEqual(['back', 'front']);
  });

  it('draws the events between its services, read from the models their last runs froze', () => {
    const shop = (folder: string, model: object): string => {
      const project = suite(folder);
      fs.writeFileSync(path.join(project, 'semantic-cucumber.json'), JSON.stringify({ application: 'shop' }));
      fs.mkdirSync(path.join(project, 'reports'));
      fs.writeFileSync(path.join(project, 'reports', modelFileName(folder)), JSON.stringify(model));
      return project;
    };
    const stock = shop('stock', { emittedEvents: ['OrderConfirmed', 'StockShortage'], events: [] });
    const mail = shop('mail', { emittedEvents: [], events: [{ id: 'OrderConfirmed', scenarios: 3 }] });
    registered = [
      { path: stock, name: 'stock', report: path.join(stock, 'reports', 'semantic-report.html') },
      { path: mail, name: 'mail', report: path.join(mail, 'reports', 'semantic-report.html') },
    ];

    const page = hub().render('/applications/shop/');

    expect(page).toMatch(/<g class="edge"[^>]* data-edge="0"[^>]*>.*?<text[^>]*>OrderConfirmed<\/text>/);
    expect(page).toMatch(/<g class="edge loose"[^>]* data-edge="1"[^>]*>.*?<text[^>]*>StockShortage<\/text>/);
  });

  it('serves its map beside a project whose configuration cannot be used', () => {
    const project = (folder: string, configuration: object): string => {
      const folderOf = suite(folder);
      fs.writeFileSync(path.join(folderOf, 'semantic-cucumber.json'), JSON.stringify(configuration));
      fs.mkdirSync(path.join(folderOf, 'reports'));
      fs.writeFileSync(path.join(folderOf, 'reports', modelFileName(folder)), JSON.stringify({ project: folder, emittedEvents: [], events: [], scenarios: [] }));
      return folderOf;
    };
    const stock = project('stock', { application: 'shop' });
    const tool = project('tool', { env: { vars: { PORT: 3001 } } });
    registered = [
      { path: stock, name: 'stock', report: path.join(stock, 'reports', 'semantic-report.html') },
      { path: tool, name: 'tool', report: path.join(tool, 'reports', 'semantic-report.html') },
    ];

    expect(applicationHomeViewIn(hub().render('/applications/shop/')).header.name).toBe('shop');
  });

  it("draws its gauges' curves from its services' histories summed", () => {
    const store = new ProjectStore(path.join(home, 'store'));
    const day = 24 * 60 * 60 * 1000;
    registered = (['back', 'front'] as const).map((folder) => {
      const project = suite(folder);
      fs.writeFileSync(path.join(project, 'semantic-cucumber.json'), JSON.stringify({ application: 'Acme' }));
      fs.mkdirSync(path.join(project, 'reports'));
      fs.writeFileSync(path.join(project, 'reports', 'semantic-exec.json'), '[]');
      fs.writeFileSync(path.join(project, 'reports', modelFileName(folder)), JSON.stringify({ quality: { percent: 70, scenarios: 10 }, execution: { summary: { passed: 1, failed: 0, total: 1, durationMs: 10 } } }));
      return { path: project, name: folder, report: path.join(project, 'reports', 'semantic-report.html') };
    });
    for (const [folder, daysAgo, semanticPercent] of [['back', 5, 60], ['front', 4, 60], ['back', 1, 80]] as const) {
      store.history.record(storeIdOf(folder), snapshot({ at: new Date(Date.now() - daysAgo * day).toISOString(), measures: { scenarios: 10, semanticPercent } }, { commit: `c${daysAgo}`, branch: 'main' }));
    }

    expect(hub(undefined, store).render('/applications/Acme/')).toMatch(/id="applicationGauges".*class="spark".*\+10 pts since [A-Z][a-z]+ \d+</s);
    expect(hub(undefined, store).render('/applications/Acme/')).toMatch(/class="gauge" data-metric="quality".*id="history"/s);
    expect((historyDataIn(hub(undefined, store).render('/applications/Acme/')) as { tracks: { name: string }[] }).tracks[0]?.name).toBe('Acme');
  });

  it('shows on the map of the application its crossing scenarios, their Boxes over the page, an old Box link leading there', () => {
    const shop = (folder: string, model: object): string => {
      const project = suite(folder);
      fs.writeFileSync(path.join(project, 'semantic-cucumber.json'), JSON.stringify({ application: 'shop' }));
      fs.mkdirSync(path.join(project, 'reports'));
      fs.writeFileSync(path.join(project, 'reports', modelFileName(folder)), JSON.stringify(model));
      return project;
    };
    const scenario = (name: string, events: object) => ({ scenario: name, key: `${name}.feature:3|${name}`, feature: `features/${name}.feature`, line: 3, inputs: [], ...events });
    const stock = shop('stock', { project: 'stock', emittedEvents: ['OrderConfirmed'], events: [], scenarios: [scenario('confirm', { emittedEvents: ['OrderConfirmed'] })] });
    const mail = shop('mail', { project: 'mail', emittedEvents: [], events: [{ id: 'OrderConfirmed', scenarios: 1 }], scenarios: [scenario('notify', { events: ['OrderConfirmed'] })] });
    registered = [
      { path: stock, name: 'stock', report: path.join(stock, 'reports', 'semantic-report.html') },
      { path: mail, name: 'mail', report: path.join(mail, 'reports', 'semantic-report.html') },
    ];

    expect(hub().render('/applications/shop/')).toContain('"title":"confirm"');
    expect(hub().render('/applications/shop/')).toContain('id="amapStage"');
    expect(hub().render('/applications/shop/box')).toContain(`location.replace('./' + (location.hash || '#exchanges'))`);
    expect(JSON.parse(hub().render('/applications/shop/model/1')).project).toBe('mail');
    expect(hub().render('/applications/Nowhere/box')).toContain('No project of this server declares the application “Nowhere”.');
  });

  it("draws beside the application's services the projects outside it that exchange with it, and not a copy of one of them", () => {
    const project = (folder: string, name: string, application: string | undefined, model: object): string => {
      const at = suite(folder);
      if (application !== undefined) fs.writeFileSync(path.join(at, 'semantic-cucumber.json'), JSON.stringify({ application }));
      fs.mkdirSync(path.join(at, 'reports'));
      fs.writeFileSync(path.join(at, 'reports', modelFileName(path.basename(folder))), JSON.stringify({ project: name, ...model }));
      registered.push({ path: at, name, report: path.join(at, 'reports', 'semantic-report.html') });
      return at;
    };
    project('stock', 'stock', 'shop', { emittedEvents: ['OrderConfirmed'], events: [] });
    project('mail', 'mail', 'support', { emittedEvents: [], events: [{ id: 'OrderConfirmed', scenarios: 1 }] });
    project(path.join('copy', 'stock'), 'stock', undefined, { emittedEvents: ['OrderConfirmed'], events: [] });
    project('tool', 'tool', undefined, { emittedEvents: ['Built'], events: [] });

    const page = hub().render('/applications/shop/');

    expect(page).toMatch(/class="node partner"[^>]* data-service="mail"/);
    expect(page.match(/class="node partner"/g)).toHaveLength(1);
    expect(page).not.toContain('data-service="tool"');
  });

  describe('an application whose services are read on different branches', () => {
    /** A service known from the store only, its last run kept on that branch. */
    const keptOn = (store: ProjectStore, name: string, branch: string, model: object): void => {
      store.describe({ id: name, name, application: 'shop' });
      store.history.record(name, snapshot({ at: '2026-11-10T10:00:00.000Z' }, { commit: `${name}-1`, branch }));
      const files = path.join(home, 'runs', name);
      fs.mkdirSync(files, { recursive: true });
      fs.writeFileSync(path.join(files, 'model.json'), JSON.stringify({ project: name, ...model }));
      store.keepLatest(name, branch, { model: path.join(files, 'model.json'), at: new Date('2026-11-10T10:00:00.000Z') });
    };
    const shopOnTwoBranches = (): ProjectStore => {
      const store = new ProjectStore(path.join(home, 'store'));
      keptOn(store, 'stock', 'feature/returns', { emittedEvents: ['OrderConfirmed', 'StockCounted'], events: [] });
      keptOn(store, 'mail', 'main', { emittedEvents: [], events: [{ id: 'OrderConfirmed', scenarios: 1 }] });
      return store;
    };

    it('says on each service the branch it is read on', () => {
      const rows = applicationHomeViewIn(hub(undefined, shopOnTwoBranches()).render('/applications/shop/')).services.rows;

      expect(Object.fromEntries(rows.map((row) => [row.name, row.branch]))).toEqual({ stock: 'read on feature/returns', mail: 'read on main' });
    });

    it('warns above the map that a hole may come from the gap between branches', () => {
      const home = applicationHomeViewIn(hub(undefined, shopOnTwoBranches()).render('/applications/shop/'));

      expect(home.branches).toBe('The services are not read on one branch: mail on main, stock on feature/returns. A hole of the map may come from this gap.');
    });

    it('gives the holes the branches the services are read on', () => {
      const answer = JSON.parse(hub(undefined, shopOnTwoBranches()).data('/applications/shop/holes') ?? '{}') as { branches?: unknown };

      expect(answer.branches).toEqual([{ branch: 'main', services: ['mail'] }, { branch: 'feature/returns', services: ['stock'] }]);
    });
  });

  describe('an application one of whose services is cloned twice', () => {
    const clonedShop = (): { work: string; exported: string } => {
      const clone = (folder: string, name: string, model: object, lastRun?: string): string => {
        const at = suite(folder);
        fs.writeFileSync(path.join(at, 'semantic-cucumber.json'), JSON.stringify({ application: 'shop' }));
        fs.mkdirSync(path.join(at, 'reports'));
        fs.writeFileSync(path.join(at, 'reports', modelFileName(path.basename(folder))), JSON.stringify({ project: name, ...(lastRun === undefined ? {} : { execution: { summary: { passed: 1, failed: 0, total: 1, durationMs: 10, endedAt: Date.parse(lastRun) } } }), ...model }));
        // The server dates a project by the run it shows, the model its folder froze.
        if (lastRun !== undefined) fs.utimesSync(path.join(at, 'reports', modelFileName(path.basename(folder))), new Date(lastRun), new Date(lastRun));
        registered.push({ path: at, name, report: path.join(at, 'reports', 'semantic-report.html'), ...(lastRun !== undefined ? { lastRun } : {}) });
        return at;
      };
      const exported = clone(path.join('exports', 'stock'), 'stock', { emittedEvents: ['OrderConfirmed'], events: [] }, '2026-11-02T10:00:00.000Z');
      const work = clone(path.join('work', 'stock'), 'stock', { emittedEvents: ['OrderConfirmed', 'StockCounted'], events: [] }, '2026-11-10T10:00:00.000Z');
      clone('mail', 'mail', { emittedEvents: [], events: [{ id: 'OrderConfirmed', scenarios: 1 }] });
      return { work, exported };
    };

    it('lists the service once among its services', () => {
      clonedShop();

      const rows = applicationHomeViewIn(hub().render('/applications/shop/')).services.rows;

      expect(rows.map((row) => row.name).sort()).toEqual(['mail', 'stock']);
    });

    it('says which folder it reads and which it leaves aside', () => {
      const { work, exported } = clonedShop();

      const rows = applicationHomeViewIn(hub().render('/applications/shop/')).services.rows;

      expect(rows.find((row) => row.name === 'stock')?.copies).toBe(`Found in 2 folders. The application reads ${work}, the most recently run, and leaves ${exported} aside.`);
      expect(rows.find((row) => row.name === 'mail')?.copies).toBeNull();
    });

    it('draws each exchange once, read from the folder run the most recently', () => {
      clonedShop();

      const holes = JSON.parse(hub().data('/applications/shop/holes') ?? '{}') as { holes: { id: string }[] };

      expect(holes.holes.map((hole) => hole.id)).toEqual(['unreceivedEvent:stock:StockCounted']);
      expect(hub().render('/applications/shop/').match(/class="node[^"]*"[^>]* data-service="stock"/g)).toHaveLength(1);
    });
  });

  // The model a service's zoom asks for is data, which the server answers apart from its pages.
  it('answers the model of a service of the application as data, and nothing else as data', () => {
    const project = suite('mail');
    fs.writeFileSync(path.join(project, 'semantic-cucumber.json'), JSON.stringify({ application: 'shop' }));
    fs.mkdirSync(path.join(project, 'reports'));
    fs.writeFileSync(path.join(project, 'reports', modelFileName('mail')), JSON.stringify({ project: 'mail', emittedEvents: [], events: [], scenarios: [] }));
    registered = [{ path: project, name: 'mail', report: path.join(project, 'reports', 'semantic-report.html') }];

    expect(JSON.parse(hub().data('/applications/shop/model/0') ?? '{}').project).toBe('mail');
    expect(hub().data('/applications/shop/model/1')).toBeUndefined();
    expect(hub().data('/applications/shop/box')).toBeUndefined();
    expect(hub().data('/projects/mail/')).toBeUndefined();
  });

  it('answers the holes of an application as data, for the skill that fills them', () => {
    const project = suite('mail');
    fs.writeFileSync(path.join(project, 'semantic-cucumber.json'), JSON.stringify({ application: 'shop' }));
    fs.mkdirSync(path.join(project, 'reports'));
    fs.writeFileSync(path.join(project, 'reports', modelFileName('mail')), JSON.stringify({ project: 'mail', emittedEvents: ['MailSent'], events: [], scenarios: [] }));
    registered = [{ path: project, name: 'mail', report: path.join(project, 'reports', 'semantic-report.html') }];

    expect(JSON.parse(hub().data('/applications/shop/holes') ?? '{}')).toEqual({ application: 'shop', holes: [{ id: 'unreceivedEvent:mail:MailSent', kind: 'unreceivedEvent', fromService: 'mail', eventId: 'MailSent' }] });
    expect(hub().data('/applications/Nowhere/holes')).toBeUndefined();
  });

  it('says so when no project declares it', () => {
    expect(hub().render('/applications/Nowhere/')).toContain('No project of this server declares the application “Nowhere”.');
  });

  it("serves the guide to feed its repository from the CI on a page of its own, once a repository is associated", () => {
    const declaring = (hubUrl?: string): void => {
      const project = suite('back');
      fs.writeFileSync(path.join(project, 'semantic-cucumber.json'), JSON.stringify({ application: 'Acme', ...(hubUrl !== undefined ? { hub: hubUrl } : {}) }));
      registered = [{ path: project, name: 'back' }];
    };
    const store = new ProjectStore(path.join(home, 'store'));

    declaring();
    expect(hub(undefined, store).render('/applications/Acme/ci')).toContain('No repository is associated yet: associate one first.');

    declaring('git@bitbucket.org:team/shop-semantic.git');
    const page = hub(undefined, store).render('/applications/Acme/ci');
    expect(page).toMatch(/<h1[^>]*>Feed Acme from the CI<\/h1>/);
    expect(page).toContain('href="/applications/Acme/"');
    expect(page).toContain('The guide only wires a results repository on GitLab or on GitHub.');
  });
});

describe('the projects of the store without a clone on this machine', () => {
  function stored(id = 'customers', name = id): ProjectStore {
    const store = new ProjectStore(path.join(home, 'store'));
    const model = path.join(home, 'model.json');
    fs.writeFileSync(model, JSON.stringify(buildReportModel(check({ root: suite('customers-clone-elsewhere') }), { project: 'customers' })));
    store.describe({ id, name, application: 'Acme' });
    store.keepLatest(id, 'main', { model, at: new Date() });
    return store;
  }

  it('are listed with the application their description gives, leading to their home as a live project does', () => {
    const back = suite('back');
    registered = [{ path: back, name: 'back' }];

    const page = hub(undefined, stored()).render('/');

    expect(page).toContain('data-application="Acme"');
    expect(page).toContain('href="/projects/customers/home"');
  });

  it('stay listed beside a project of another repository whose file was copied from them', () => {
    const billing = suite('billing');
    fs.writeFileSync(path.join(billing, 'semantic-cucumber.json'), JSON.stringify({ project: { id: 'customers', name: 'Billing' } }));
    const git = (...args: string[]) => execFileSync('git', ['-C', billing, '-c', 'user.name=t', '-c', 'user.email=t@t', ...args]);
    git('init', '--quiet');
    git('remote', 'add', 'origin', 'git@example.com:shop/billing.git');
    git('commit', '--quiet', '--allow-empty', '-m', 'first');
    registered = [{ path: billing, name: 'billing' }];
    const store = stored();
    store.describe({ id: 'customers', name: 'Customers', roots: ['r1'], repository: 'git@example.com:shop/customers.git' });

    expect(railEntriesOf(hub(undefined, store).render('/')).map(({ name }) => name).sort()).toEqual(['Billing', 'Customers']);
  });

  it('have a home read from their last run, leading to their report, with nothing to run them with', () => {
    registered = [{ path: suite('back'), name: 'back' }];

    const page = hub(undefined, stored()).render('/projects/customers/home');

    expect(page).toContain('id="execTile" href="/projects/customers/execution"');
    expect(page).not.toContain('id="runTile"');
    expect(page).not.toContain('id="runStop"');
  });

  it('show their last report, kept in the store, with nothing to run them with', () => {
    registered = [{ path: suite('back'), name: 'back' }];

    const page = hub(undefined, stored()).render('/projects/customers/');

    expect(page).toContain('In customers-clone-elsewhere');
    expect(page).not.toContain('No report');
  });

  it('show their reports beside the rail of the home, the project marked, as a live project does', () => {
    registered = [{ path: suite('back'), name: 'back' }];
    const server = hub(undefined, stored());

    for (const page of [server.render('/projects/customers/') ?? '', server.render('/projects/customers/execution') ?? '']) {
      expect(page).toContain('<body class="with-rail">');
      expect(page).toMatch(/<aside class="rail"[^>]*>[\s\S]*aria-current="page"[^>]*>[\s\S]*?customers/);
      expect(page).toContain('<a class="frame-title" href="/projects/customers/home">customers</a>');
    }
  });

  it("show in a clone that never ran: the run a colleague published, once fetched", () => {
    const user = suite('customers');
    registered = [{ path: user, name: 'customers', application: 'Acme' }];
    const server = hub(undefined, stored());
    server.confide(launchOf(user, { root: '.', rootGiven: false }));

    expect(projectHomeViewIn(server.render('/projects/customers/home')).runTile?.title).toBe('Start a new run');
    expect(server.render('/applications/Acme/')).not.toContain('No run yet: its measures');
  });

  it('are not listed beside a clone confided to the server though the registry does not list it, which keeps its own address', () => {
    registered = [{ path: suite('back'), name: 'back' }];
    const server = hub(undefined, stored());

    const id = server.confide(launchOf(suite('customers'), { root: '.', rootGiven: false }));

    expect(id).toBe('customers');
    expect(railEntriesOf(server.render('/')).filter((entry) => entry.name === 'customers')).toHaveLength(1);
  });

  it('are not listed twice when this machine has a clone', () => {
    const user = suite('customers');
    registered = [{ path: user, name: 'customers' }];

    const page = hub(undefined, stored()).render('/');

    expect(railEntriesOf(page).filter((entry) => entry.name === 'customers')).toHaveLength(1);
  });

  it('are not listed twice when this machine has a clone of a scoped project, the store knowing it by its id', () => {
    registered = [{ path: suite('customers'), name: '@acme/customers' }];
    // '@acme/customers': leading @ dropped, '/' becomes a dash.
    const page = hub(undefined, stored('acme-customers', '@acme/customers')).render('/');

    expect(railEntriesOf(page)).toHaveLength(1);
  });
});

describe('forgetting a project', () => {
  const copies = () => {
    const kept = suite(path.join('story', 'demo-shop', 'orders'));
    const copy = suite(path.join('codex-try', 'orders'));
    const registry = new ProjectRegistry(path.join(home, 'projects.json'));
    registry.record({ path: kept, name: 'orders', at: new Date('2026-10-17T08:00:00Z') });
    registry.record({ path: copy, name: 'orders', at: new Date('2026-10-17T09:00:00Z') });
    const server = new ProjectHub({
      version: '1.2.0',
      registered: () => registry.list(),
      registry: {
        forget: (projectPath) => registry.forget(projectPath),
        remember: (project) => registry.remember(project),
        isNewer: () => registry.isNewer(),
        refuseGrouping: (projectPaths) => registry.refuseGrouping(projectPaths),
        refusedGroupings: () => registry.refusedGroupings(),
      },
      settings: () => ({ file: '/conf/config.json', port: 4242 }),
      translate: createTranslator(CATALOGS.en, 'en'),
      locale: () => 'en',
      runnerOf: () => ({ run: async () => true }),
    });
    return { kept, copy, registry, server };
  };
  const idOf = (projectPath: string) => hashedProjectId({ path: projectPath, name: 'orders' });

  // On the rail, a slip of the hand took a project out: it is forgotten from its own page, after a question.
  it('offers no forgetting on the rail', () => {
    const { server } = copies();

    expect(server.render('/')).not.toContain('rail-forget');
  });

  it('takes the project out of the registry, its folder untouched, and puts it back when asked', () => {
    const { copy, registry, server } = copies();
    const id = idOf(copy);

    expect(server.control('/__semantic-cucumber/projects/forget', 'POST')?.(JSON.stringify({ id })).status).toBe(200);
    expect(registry.list().map((project) => project.path)).not.toContain(copy);
    expect(fs.existsSync(copy)).toBe(true);

    expect(server.control('/__semantic-cucumber/projects/remember', 'POST')?.(JSON.stringify({ id })).status).toBe(200);
    expect(registry.list().map((project) => project.path)).toContain(copy);
  });

  it('stops serving a project it was confided once it is forgotten', () => {
    const { copy, server } = copies();
    const servedProjects = () => JSON.parse(server.control('/__semantic-cucumber', 'GET', 'command')?.('').body ?? '{}').projects;
    server.confide(launchOf(copy, { root: '.', rootGiven: false }));
    expect(servedProjects()).toEqual([copy]);

    expect(server.control('/__semantic-cucumber/projects/forget', 'POST')?.(JSON.stringify({ id: idOf(copy) })).status).toBe(200);

    expect(servedProjects()).toEqual([]);
  });

  it('forgets nothing in a registry a later version wrote, and says to update', () => {
    const { server } = copies();
    const registryFile = path.join(home, 'projects.json');
    fs.writeFileSync(registryFile, JSON.stringify({ format: 3, projects: [] }));

    expect(server.control('/__semantic-cucumber/projects/forget', 'POST')?.(JSON.stringify({ id: 'orders' }))).toMatchObject({ status: 409, body: expect.stringContaining('Update semantic-cucumber') });
    expect(server.control('/__semantic-cucumber/projects/remember', 'POST')?.(JSON.stringify({ id: 'orders' })).status).toBe(409);
    expect(server.control('/__semantic-cucumber/applications/refused', 'POST')?.(JSON.stringify({ members: ['orders'] })).status).toBe(409);
    expect(JSON.parse(fs.readFileSync(registryFile, 'utf8'))).toEqual({ format: 3, projects: [] });
  });

  it('forgets nothing it does not know, and nothing where it may not write the registry', () => {
    const { server } = copies();
    expect(server.control('/__semantic-cucumber/projects/forget', 'POST')?.(JSON.stringify({ id: 'nowhere' })).status).toBe(404);
    expect(hub().control('/__semantic-cucumber/projects/forget', 'POST')?.(JSON.stringify({ id: 'orders' })).status).toBe(404);
  });
});

/** What the title of a report's home says after the project's name, as an English reader reads it. */
function homeTitleIn(page: string): unknown {
  const view = /<script id="homeView" type="application\/json">([\s\S]*?)<\/script>/.exec(page)?.[1];
  return view === undefined ? undefined : (inEnglish(JSON.parse(view)) as { header: { title: { scope: unknown } } }).header.title.scope;
}

describe('the run of a branch and a stack an address names', () => {
  /** customers: main and feat/x ran on mysql, each with a report of its own. */
  function twoBranches(): ProjectStore {
    const store = new ProjectStore(path.join(home, 'store'));
    store.describe({ id: 'customers', name: 'customers' });
    const ran = (track: string, report: string, at: string) => {
      const kept = fs.mkdtempSync(path.join(home, 'kept-'));
      fs.writeFileSync(path.join(kept, 'model.json'), JSON.stringify(buildReportModel(check({ root: suite(report) }), { project: 'customers' })));
      store.history.record('customers', snapshot({ at, played: { stack: 'mysql' } }, { branch: track, commit: `c-${at}` }));
      store.keepLatest('customers', track, { model: path.join(kept, 'model.json'), at: new Date(at) }, 'mysql');
    };
    ran('main', 'customers-on-main', '2026-11-04T10:00:00Z');
    ran('feat/x', 'customers-on-feature', '2026-11-05T10:00:00Z');
    return store;
  }

  it('opens the report of that run for a project known from the store only', () => {
    registered = [{ path: suite('back'), name: 'back' }];
    const server = hub(undefined, twoBranches());

    expect(server.render('/projects/customers/execution/main/mysql')).toContain('In customers-on-main');
    expect(server.render('/projects/customers/execution/feat-x~79b4cc55/mysql')).toContain('In customers-on-feature');
    expect(homeTitleIn(server.render('/projects/customers/execution/feat-x~79b4cc55/mysql'))).toEqual(['branch feat/x']);
  });

  it('opens the report of that run for a project confided here, not the run its home shows', () => {
    const clone = suite('customers');
    execFileSync('git', ['init', '-q', '-b', 'feat/x', clone]);
    registered = [{ path: clone, name: 'customers' }];
    const server = hub(undefined, twoBranches());
    server.confide(launchOf(clone, { root: '.', rootGiven: false }));

    expect(server.render('/projects/customers/execution')).toContain('In customers-on-feature');
    expect(server.render('/projects/customers/execution/main/mysql')).toContain('In customers-on-main');
    expect(homeTitleIn(server.render('/projects/customers/execution'))).toEqual(['branch feat/x']);
    expect(homeTitleIn(server.render('/projects/customers/execution/main/mysql'))).toEqual(['branch main']);
  });

  // Each stack ends in its turn, the last one when the whole run does: its page is still its own.
  it('opens the run of every stack and that of each, for a project whose clone played them all', () => {
    const back = suite('back');
    execFileSync('git', ['init', '-q', '-b', 'main', back]);
    const ended = { mysql: Date.UTC(2026, 10, 4, 10), kafka: Date.UTC(2026, 10, 4, 10, 1) };
    const runOn = (stack: keyof typeof ended) => ({ feature: 'features/a.feature', scenario: 'In back', line: 3, status: 'passed' as const, durationMs: 1, stack, suitePlayed: 'whole' as const, endedAt: ended[stack] });
    const store = new ProjectStore(path.join(home, 'store'));
    store.describe({ id: 'back', name: 'back' });
    for (const stack of ['mysql', 'kafka'] as const) {
      const { destination: model } = writeFrozenModel(fs.mkdtempSync(path.join(home, 'kept-')), 'back', check({ root: back }), [runOn(stack)]);
      store.history.record('back', snapshot({ at: new Date(ended[stack]).toISOString(), played: { stack } }, { branch: 'main', commit: 'c1' }));
      store.keepLatest('back', 'main', { model, at: new Date(ended[stack]) }, stack);
    }
    fs.mkdirSync(path.join(back, 'reports'));
    writeRunFile(path.join(back, 'reports', 'semantic-exec.json'), [runOn('mysql'), runOn('kafka')]);
    writeFrozenModel(path.join(back, 'reports'), 'back', check({ root: back }), [runOn('mysql'), runOn('kafka')]);
    registered = [{ path: back, name: 'back', report: path.join(back, 'reports', 'semantic-report.html') }];
    const server = hub(undefined, store);
    server.confide(launchOf(back, { root: '.', rootGiven: false }));

    const stacksOn = (address: string): unknown => (JSON.parse(/<script id="report" type="application\/json">([\s\S]*?)<\/script>/.exec(server.render(address))![1]!) as { execution: { stacks: unknown } }).execution.stacks;

    expect(stacksOn('/projects/back/execution')).toEqual(['mysql', 'kafka']);
    expect(stacksOn('/projects/back/execution/main/all')).toEqual(['mysql', 'kafka']);
    expect(stacksOn('/projects/back/execution/main/mysql')).toEqual(['mysql']);
    expect(stacksOn('/projects/back/execution/main/kafka')).toEqual(['kafka']);
    expect(frameOf(server.render('/projects/back/execution')).partialRun).toBeNull();
  });

  it('opens the run of a branch of a project that declares no stacks, by its branch alone', () => {
    registered = [{ path: suite('back'), name: 'back' }];
    const store = new ProjectStore(path.join(home, 'store'));
    store.describe({ id: 'customers', name: 'customers' });
    const kept = fs.mkdtempSync(path.join(home, 'kept-'));
    fs.writeFileSync(path.join(kept, 'model.json'), JSON.stringify(buildReportModel(check({ root: suite('customers-without-stacks') }), { project: 'customers' })));
    store.history.record('customers', snapshot({ at: '2026-11-04T10:00:00Z' }, { branch: 'feat/x', commit: 'c1' }));
    store.keepLatest('customers', 'feat/x', { model: path.join(kept, 'model.json'), at: new Date() });

    expect(hub(undefined, store).render('/projects/customers/execution/feat-x~79b4cc55')).toContain('In customers-without-stacks');
  });

  it("shows on a project's home a tile per branch, the branch checked out first, each leading to its report", () => {
    const clone = suite('customers');
    const git = (...args: string[]) => execFileSync('git', ['-C', clone, '-c', 'user.name=t', '-c', 'user.email=t@example.com', ...args], { stdio: 'ignore' });
    git('init', '-q', '-b', 'main');
    git('commit', '-q', '--allow-empty', '-m', 'start');
    git('checkout', '-q', '-b', 'feat/x');
    registered = [{ path: clone, name: 'customers' }];
    const server = hub(undefined, twoBranches());
    server.confide(launchOf(clone, { root: '.', rootGiven: false }));

    const home = projectHomeViewIn(server.render('/projects/customers/home'));

    expect(home.reportTile).toBeNull();
    expect(home.runs?.stacks[0]?.leading.map((tile) => [tile.track, tile.current, tile.href])).toEqual([
      ['feat/x', 'current branch', '/projects/customers/execution/feat-x~79b4cc55/mysql'],
      ['main', null, '/projects/customers/execution/main/mysql'],
    ]);
  });

  it("shows the same tiles on the home of a project known from the store only, without a branch checked out", () => {
    registered = [{ path: suite('back'), name: 'back' }];

    const home = projectHomeViewIn(hub(undefined, twoBranches()).render('/projects/customers/home'));

    expect(home.runs?.stacks[0]?.leading.map((tile) => tile.track)).toEqual(['main']);
    expect(home.runs?.stacks[0]?.others.map((tile) => tile.track)).toEqual(['feat/x']);
  });

  it('says no run is kept there rather than opening another', () => {
    registered = [{ path: suite('back'), name: 'back' }];
    const page = hub(undefined, twoBranches()).render('/projects/customers/execution/main/postgres');

    expect(page).toContain('No run of customers is kept for the branch main on the stack postgres.');
    expect(page).not.toContain('In customers-on-');
  });
});

describe('a project whose last run played part of the suite', () => {
  const EMPTY_RUN_FILE = JSON.stringify(runFileOf([] as never));
  const scenarioKeys = ['features/a.feature:3|In back', 'features/a.feature:9|Also in back'];
  const modelOf = (played: number, semanticPercent: number, endedAt = Date.now()) => ({
    quality: { percent: semanticPercent, scenarios: 2 },
    scenarios: scenarioKeys.map((key) => ({ key })),
    execution: { suitePlayed: played < scenarioKeys.length ? 'part' : 'whole', summary: { passed: played, failed: 0, total: played, durationMs: 10, endedAt }, byScenario: Object.fromEntries(scenarioKeys.slice(0, played).map((key) => [key, {}])) },
  });

  function playedPartly(): { store: ProjectStore; back: string } {
    const back = suite('back');
    fs.mkdirSync(path.join(back, 'reports'));
    fs.writeFileSync(path.join(back, 'reports', 'semantic-exec.json'), EMPTY_RUN_FILE);
    fs.writeFileSync(path.join(back, 'reports', modelFileName('back')), JSON.stringify(modelOf(1, 30)));
    const kept = fs.mkdtempSync(path.join(home, 'kept-'));
    fs.writeFileSync(path.join(kept, 'semantic-exec.json'), EMPTY_RUN_FILE);
    fs.writeFileSync(path.join(kept, modelFileName('back')), JSON.stringify(modelOf(2, 80)));
    const store = new ProjectStore(path.join(home, 'store'));
    store.keepLatest(storeIdOf('back'), 'main', { model: path.join(kept, modelFileName('back')), at: new Date(Date.now() - 60 * 60 * 1000) });
    return { store, back };
  }

  it('reads its last complete run on its home, and offers the partial one in its first sentence', () => {
    const { store, back } = playedPartly();
    const server = hub(undefined, store);
    server.confide(launchOf(back, { root: '.', rootGiven: false }));

    const page = server.render('/projects/back/home');

    expect(page).toContain('Last complete run');
    expect(page).toContain('A more recent partial run: 1 scenario of 2');
    expect(homeGaugeOf(page, 'Semantic rating')).toBe(80);
  });

  it('reads the run of its default stack, not that of a narrower stack played since', () => {
    const { store, back } = playedPartly();
    fs.writeFileSync(path.join(back, 'semantic-cucumber.json'), JSON.stringify({ stacks: { full: { vars: {} }, narrow: { vars: {}, tags: '@narrow' } }, defaultStack: 'full' }));
    const narrow = fs.mkdtempSync(path.join(home, 'narrow-'));
    fs.writeFileSync(path.join(narrow, 'semantic-exec.json'), EMPTY_RUN_FILE);
    fs.writeFileSync(path.join(narrow, modelFileName('back')), JSON.stringify(modelOf(2, 10)));
    store.keepLatest(storeIdOf('back'), 'main', { model: path.join(narrow, modelFileName('back')), at: new Date(Date.now() - 30 * 60 * 1000) }, 'narrow');
    const server = hub(undefined, store);
    server.confide(launchOf(back, { root: '.', rootGiven: false }));

    expect(homeGaugeOf(server.render('/projects/back/home'), 'Semantic rating')).toBe(80);
  });

  it('serves the report of its last complete run to a page that only knows it from the registry, not the file a partial run overwrote', () => {
    const { store, back } = playedPartly();
    const analysed = buildReportModel(check({ root: back }), { project: 'back' });
    fs.writeFileSync(store.latest(storeIdOf('back'), 'main')!.model, JSON.stringify({ ...analysed, quality: { ...analysed.quality, percent: 80 } }));
    fs.writeFileSync(path.join(back, 'reports', 'semantic-report.html'), '<p>the partial run wrote this</p>');
    registered = [{ path: back, name: 'back', report: path.join(back, 'reports', 'semantic-report.html') }];

    const page = hub(undefined, store).render('/projects/back/');

    expect(page).not.toContain('the partial run wrote this');
    expect(page).toContain('"percent":80');
    expect(frameOf(page).partialRun).toBeNull();
  });

  it("adds the last complete run of the service to its application's gauges, not the partial one", () => {
    const { store, back } = playedPartly();
    fs.writeFileSync(path.join(back, 'semantic-cucumber.json'), JSON.stringify({ application: 'Acme' }));
    registered = [{ path: back, name: 'back', report: path.join(back, 'reports', 'semantic-report.html') }];

    expect(applicationGaugeOf(hub(undefined, store).render('/applications/Acme/'), 'Semantic rating')).toBe(80);
  });

  it('dates in the list of projects its last complete run, not the partial run the registry dated', () => {
    const { store, back } = playedPartly();
    const partialAt = '2026-10-10T08:00:00.000Z';
    registered = [{ path: back, name: 'back', lastRun: partialAt }, { path: suite('front'), name: 'front' }];
    const server = hub(undefined, store);
    server.confide(launchOf(back, { root: '.', rootGiven: false }));

    const page = server.render('/projects/back/home');

    expect(page).toContain(localDateTime(store.latest(storeIdOf('back'), 'main')!.at.toISOString()));
    expect(page).not.toContain(localDateTime(partialAt));
  });

  it.each([
    ['registered', true],
    ['only confided to the server', false],
  ])('dates in the rail the last complete run of the only project the server knows, %s, and offers no forgetting of it', (_how, inTheRegistry) => {
    const { store, back } = playedPartly();
    registered = inTheRegistry ? [{ path: back, name: 'back' }] : [];
    const server = hub(undefined, store);
    server.confide(launchOf(back, { root: '.', rootGiven: false }));

    const page = server.render('/projects/back/home');
    const current = railEntriesOf(page).find((entry) => entry.state === 'current');

    expect(JSON.stringify(current?.run)).toContain(localDateTime(store.latest(storeIdOf('back'), 'main')!.at.toISOString()));
    expect(projectHomeViewIn(page).forget).toBeNull();
  });

  it('draws on its application map a service whose only run played part of the suite as partial, though the registry did not say so', () => {
    const { back } = playedPartly();
    const emitting = path.join(back, 'reports', modelFileName('back'));
    fs.writeFileSync(emitting, JSON.stringify({ ...JSON.parse(fs.readFileSync(emitting, 'utf8')), emittedEvents: ['OrderPlaced'] }));
    const front = suite('front');
    fs.mkdirSync(path.join(front, 'reports'));
    fs.writeFileSync(path.join(front, 'reports', 'semantic-exec.json'), EMPTY_RUN_FILE);
    fs.writeFileSync(path.join(front, 'reports', modelFileName('front')), JSON.stringify({ ...modelOf(2, 50), events: [{ id: 'OrderPlaced', scenarios: 1 }] }));
    for (const service of [back, front]) fs.writeFileSync(path.join(service, 'semantic-cucumber.json'), JSON.stringify({ application: 'Acme' }));
    registered = [back, front].map((service) => ({ path: service, name: path.basename(service), report: path.join(service, 'reports', 'semantic-report.html') }));

    const page = hub().render('/applications/Acme/');

    expect(page).toMatch(/class="node[^"]*"[^>]* data-service="front"/);
    expect(page).toMatch(/class="node[^"]* partial"[^>]* data-service="back"/);
  });

  it('without a store, reads the suite model a narrowed run kept as its last complete run, its report included, and serves the narrowed run apart', () => {
    const back = suite('back');
    fs.writeFileSync(path.join(back, 'features', 'b.feature'), 'Feature: back\n\n  Scenario: Also in back\n    Given a step\n');
    fs.mkdirSync(path.join(back, 'reports'));
    const analysed = buildReportModel(check({ root: back }), { project: 'back' });
    const played = Object.fromEntries(analysed.scenarios.map((scenario) => [scenario.key, {}]));
    fs.writeFileSync(path.join(back, 'reports', modelFileName('back')), JSON.stringify({ ...analysed, quality: { ...analysed.quality, percent: 80 }, execution: { summary: { passed: 1, failed: 0, total: 1, durationMs: 10, endedAt: Date.now() }, byScenario: played } }));
    const narrowedLater = new Date(Date.now() + 60_000);
    fs.writeFileSync(path.join(back, 'reports', 'semantic-exec.json'), JSON.stringify(runFileOf([{ feature: 'features/a.feature', scenario: 'In back', line: 3, status: 'passed', durationMs: 1, endedAt: narrowedLater.getTime() }] as never)));
    fs.utimesSync(path.join(back, 'reports', 'semantic-exec.json'), narrowedLater, narrowedLater);
    const server = hub();
    server.confide(launchOf(back, { root: '.', rootGiven: false }));

    expect(server.render('/projects/back/home')).toContain('Last complete run');
    const execution = server.render('/projects/back/execution');
    expect(execution).toContain('"percent":80');
    expect(frameOf(execution).partialRun).toBeNull();
    // The suite holds a.feature and b.feature, one scenario each, and the narrowed run played a.feature alone.
    expect(frameOf(server.render('/projects/back/partial')).partialRun).toMatchObject({ played: 1, total: 2, complete: '/projects/back/execution' });
  });

  it('tells, on the report of the partial run, what it stands for and where the complete one is', () => {
    const { store, back } = playedPartly();
    fs.writeFileSync(store.latest(storeIdOf('back'), 'main')!.model, JSON.stringify(buildReportModel(check({ root: back }), { project: 'back' })));
    const server = hub(undefined, store);
    server.confide(launchOf(back, { root: '.', rootGiven: false }));

    const partial = server.render('/projects/back/partial');

    expect(frameOf(partial).partialRun).toMatchObject({ played: 1, total: 2, complete: '/projects/back/execution' });
    expect(frameOf(server.render('/projects/back/execution')).partialRun).toBeNull();
  });
});

describe('a project measured on several branches and stacks', () => {
  const day = 24 * 60 * 60 * 1000;
  const key = 'features/a.feature:3|In back';
  const modelAt = (semanticPercent: number, at: Date) => ({ quality: { percent: semanticPercent, scenarios: 1 }, scenarios: [{ key }], execution: { summary: { passed: 1, failed: 0, total: 1, durationMs: 10, endedAt: at.getTime() }, byScenario: { [key]: {} } } });

  /** Each run: its point in the history and, the last of its branch and stack, its files kept in the store. */
  function measured(store: ProjectStore, runs: readonly (readonly [number, string, string, number])[]): void {
    for (const [daysAgo, branch, stack, semanticPercent] of runs) {
      const at = new Date(Date.now() - daysAgo * day);
      store.history.record(storeIdOf('back'), snapshot({ at: at.toISOString(), played: { stack }, measures: { scenarios: 1, semanticPercent } }, { commit: `c${daysAgo}`, branch }));
      const kept = fs.mkdtempSync(path.join(home, 'kept-'));
      fs.writeFileSync(path.join(kept, 'semantic-exec.json'), JSON.stringify(runFileOf([] as never)));
      fs.writeFileSync(path.join(kept, modelFileName('back')), JSON.stringify(modelAt(semanticPercent, at)));
      store.keepLatest(storeIdOf('back'), branch, { model: path.join(kept, modelFileName('back')), at }, stack);
    }
  }

  /** A clone of the application Acme, its last run that of `feat/x` at 80 %, then `branch` checked out. */
  function cloneOn(branch: string): string {
    const back = suite('back');
    fs.writeFileSync(path.join(back, 'semantic-cucumber.json'), JSON.stringify({ application: 'Acme' }));
    const git = (...args: string[]) => execFileSync('git', ['-C', back, '-c', 'user.name=t', '-c', 'user.email=t@example.com', ...args], { stdio: 'ignore' });
    git('init', '-q', '-b', 'main');
    git('commit', '-q', '--allow-empty', '-m', 'start');
    if (branch !== 'main') git('checkout', '-q', '-b', branch);
    fs.mkdirSync(path.join(back, 'reports'));
    fs.writeFileSync(path.join(back, 'reports', 'semantic-exec.json'), JSON.stringify(runFileOf([] as never)));
    const ranAt = new Date(Date.now() - 2 * day);
    fs.writeFileSync(path.join(back, 'reports', modelFileName('back')), JSON.stringify(modelAt(80, ranAt)));
    fs.utimesSync(path.join(back, 'reports', 'semantic-exec.json'), ranAt, ranAt);
    registered = [{ path: back, name: 'back', report: path.join(back, 'reports', 'semantic-report.html') }];
    return back;
  }

  it("draws its application's curve on the branch its clone has checked out, as its gauges read it", () => {
    const store = new ProjectStore(path.join(home, 'store'));
    measured(store, [[10, 'main', '', 20], [5, 'main', '', 40], [2, 'feat/x', '', 80]]);
    cloneOn('main');

    const page = hub(undefined, store).render('/applications/Acme/');

    expect(applicationGaugeOf(page, 'Semantic rating')).toBe(40);
    expect(page).toMatch(/\+20 pts since/);
    expect(page).not.toMatch(/\+60 pts/);
  });

  it('draws its home on the branch last measured when the branch checked out never was, as its gauges read it', () => {
    const store = new ProjectStore(path.join(home, 'store'));
    measured(store, [[10, 'main', '', 20], [5, 'main', '', 40], [2, 'feat/x', '', 80]]);
    const back = cloneOn('topic');
    const server = hub(undefined, store);
    server.confide(launchOf(back, { root: '.', rootGiven: false }));

    const page = server.render('/projects/back/home');

    expect(homeGaugeOf(page, 'Semantic rating')).toBe(80);
    expect(page).toMatch(/\+60 pts since/);
  });

  /** `feat` left `main` long before any run: in git, the points of `main` are no part of its past. */
  function cloneWithAnEarlyBranch(checkedOut: string): string {
    const back = cloneOn('main');
    const early = { ...process.env, GIT_AUTHOR_DATE: '2026-01-01T00:00:00Z', GIT_COMMITTER_DATE: '2026-01-01T00:00:00Z' };
    const git = (...args: string[]) => execFileSync('git', ['-C', back, '-c', 'user.name=t', '-c', 'user.email=t@example.com', ...args], { stdio: 'ignore', env: early });
    git('commit', '-q', '--amend', '--allow-empty', '-m', 'start');
    git('branch', 'feat/x');
    git('commit', '-q', '--allow-empty', '-m', 'on main');
    git('checkout', '-q', checkedOut === 'feat/x' ? 'feat/x' : '-b', ...(checkedOut === 'feat/x' ? [] : [checkedOut]));
    return back;
  }

  it("draws its application's curve of a branch from where the branch left main in git, not from main's later points", () => {
    const store = new ProjectStore(path.join(home, 'store'));
    measured(store, [[10, 'main', '', 20], [5, 'main', '', 40], [2, 'feat/x', '', 80]]);
    cloneWithAnEarlyBranch('feat/x');

    const page = hub(undefined, store).render('/applications/Acme/');

    expect(applicationGaugeOf(page, 'Semantic rating')).toBe(80);
    expect(page).not.toMatch(/\+60 pts/);
  });

  it('draws no history on its home for a branch of a single point, rather than the curve of another branch', () => {
    const store = new ProjectStore(path.join(home, 'store'));
    measured(store, [[10, 'main', '', 20], [5, 'main', '', 40], [2, 'feat/x', '', 80]]);
    const back = cloneWithAnEarlyBranch('topic');
    const server = hub(undefined, store);
    server.confide(launchOf(back, { root: '.', rootGiven: false }));

    const page = server.render('/projects/back/home');

    expect(homeGaugeOf(page, 'Semantic rating')).toBe(80);
    expect(historyDataIn(page)).toBeUndefined();
  });

  /** Points « Rebuild the past » adds: measured from the code at a commit, no run behind them, no files kept. */
  function rebuilt(store: ProjectStore, points: readonly (readonly [number, string, number])[]): void {
    for (const [daysAgo, branch, semanticPercent] of points) {
      store.history.record(storeIdOf('back'), snapshot({ at: new Date(Date.now() - daysAgo * day).toISOString(), origin: 'analysis', measures: { scenarios: 1, semanticPercent } }, { commit: `a${daysAgo}`, branch }));
    }
  }

  /** The end of the curve the history panel of a page opens on, in the shape the page carries it. */
  const panelEnd = (page: string): unknown =>
    (historyDataIn(page) as { tracks: { points: { values: Record<string, number> }[] }[] } | undefined)?.tracks[0]?.points.at(-1)?.values.quality;

  it('ends its curves at its run of reference, not at points rebuilt from the code after it', () => {
    const store = new ProjectStore(path.join(home, 'store'));
    measured(store, [[10, 'main', '', 20], [5, 'main', '', 40]]);
    rebuilt(store, [[1, 'main', 90]]);
    const back = cloneOn('main');
    const server = hub(undefined, store);
    server.confide(launchOf(back, { root: '.', rootGiven: false }));

    expect(panelEnd(server.render('/projects/back/home'))).toBe(40);
    expect(panelEnd(server.render('/applications/Acme/'))).toBe(40);
  });

  it('shows the branch checked out only once a run of it was kept, not for points rebuilt from its code', () => {
    const store = new ProjectStore(path.join(home, 'store'));
    measured(store, [[10, 'main', '', 20], [5, 'main', '', 40]]);
    rebuilt(store, [[3, 'feat/x', 70], [1, 'feat/x', 90]]);
    const back = cloneWithAnEarlyBranch('feat/x');
    const server = hub(undefined, store);
    server.confide(launchOf(back, { root: '.', rootGiven: false }));

    const projectHome = server.render('/projects/back/home');
    expect(homeGaugeOf(projectHome, 'Semantic rating')).toBe(40);
    expect(panelEnd(projectHome)).toBe(40);
    expect(panelEnd(server.render('/applications/Acme/'))).toBe(40);
  });

  it('reads the branch a clone has checked out and where it left main, though the clone holds no run files', () => {
    const store = new ProjectStore(path.join(home, 'store'));
    measured(store, [[10, 'main', '', 20], [5, 'main', '', 40], [3, 'feat/x', '', 80], [1, 'feat/x', '', 90]]);
    const back = cloneWithAnEarlyBranch('feat/x');
    fs.rmSync(path.join(back, 'reports'), { recursive: true });
    const server = hub(undefined, store);
    server.confide(launchOf(back, { root: '.', rootGiven: false }));

    const projectHome = server.render('/projects/back/home');
    const application = server.render('/applications/Acme/');
    expect(projectHome).toMatch(/\+10 pts since/);
    expect(application).toMatch(/\+10 pts since/);
    expect(application).not.toMatch(/\+70 pts/);
  });

  it('counts in its application a project confided to the server, though the registry does not list it', () => {
    const back = cloneOn('main');
    registered = [];
    const server = hub();
    server.confide(launchOf(back, { root: '.', rootGiven: false }));

    expect(applicationGaugeOf(server.render('/applications/Acme/'), 'Semantic rating')).toBe(80);
  });

  it('shows a project known from the store only on the stack it plays by default, not a narrower one measured since', () => {
    const store = new ProjectStore(path.join(home, 'store'));
    measured(store, [[10, 'main', 'full', 20], [5, 'main', 'full', 40], [2, 'main', 'narrow', 90]]);
    store.describe({ id: storeIdOf('back'), name: 'back', application: 'Acme', defaultStack: 'full' });

    const page = hub(undefined, store).render('/applications/Acme/');

    expect(applicationGaugeOf(page, 'Semantic rating')).toBe(40);
    expect(page).toMatch(/\+20 pts since/);
  });
});


describe('the report of a run, rendered from the model the run froze', () => {
  const RUN = { feature: 'features/a.feature', scenario: 'In back', line: 3, status: 'passed', durationMs: 1 };
  const embeddedModel = (page: string) => JSON.parse(/<script id="report" type="application\/json">([\s\S]*?)<\/script>/.exec(page)![1]!);
  const later = (seconds: number) => new Date(Date.now() + seconds * 1000);

  function ranOnce(): string {
    const back = suite('back');
    const ranAt = later(-60);
    fs.mkdirSync(path.join(back, 'reports'));
    const runs = [{ ...RUN, endedAt: ranAt.getTime() }] as ReportModelOptions['runs'];
    fs.writeFileSync(path.join(back, 'reports', 'semantic-exec.json'), JSON.stringify(runFileOf(runs as never)));
    fs.writeFileSync(path.join(back, 'reports', modelFileName('back')), JSON.stringify(buildReportModel(check({ root: back }), { runs, project: 'back' })));
    for (const file of ['semantic-exec.json', modelFileName('back')]) fs.utimesSync(path.join(back, 'reports', file), ranAt, ranAt);
    for (const source of ['features/a.feature', 'features']) fs.utimesSync(path.join(back, source), later(-120), later(-120));
    return back;
  }

  function edited(back: string): void {
    const feature = path.join(back, 'features', 'a.feature');
    fs.writeFileSync(feature, `\n\n\n${fs.readFileSync(feature, 'utf8')}  Scenario: Added since\n    Given a step\n`);
  }

  function served(back: string): ProjectHub {
    const server = hub();
    server.confide(launchOf(back, { root: '.', rootGiven: false }));
    return server;
  }

  it('shows its scenarios played as the run played them, lines inserted in their feature since', () => {
    const back = ranOnce();
    edited(back);

    const model = embeddedModel(served(back).render('/projects/back/execution'));

    expect(model.scenarios.map((scenario: { key: string }) => scenario.key)).toEqual(['features/a.feature:3|In back']);
    expect(Object.keys(model.execution.byScenario)).toEqual(['features/a.feature:3|In back']);
  });

  it('bears the name the project has now, chosen since the run', () => {
    const back = ranOnce();
    const server = served(back);
    fs.writeFileSync(path.join(back, 'semantic-cucumber.json'), JSON.stringify({ project: { id: 'back', name: 'Commandes' } }));

    expect(embeddedModel(server.render('/projects/back/execution')).project).toBe('Commandes');
  });

  it('says the sources changed since the run, and leads to the analysis that shows them', () => {
    const back = ranOnce();
    edited(back);

    const page = served(back).render('/projects/back/execution');

    expect(frameOf(page).sourcesChanged).toEqual({ analysis: '/projects/back/analyse' });
  });

  it('says nothing of the sources when none changed since the run', () => {
    expect(frameOf(served(ranOnce()).render('/projects/back/execution')).sourcesChanged).toBeNull();
  });

  describe('of a project kept in git', () => {
    const git = (back: string, ...args: string[]) => execFileSync('git', ['-C', back, '-c', 'user.email=suite@example.com', '-c', 'user.name=suite', ...args], { stdio: 'ignore' });

    // Frozen as the end of a run freezes it: with the commit of the sources it read, and whether they had changes.
    function committedThenRan(): string {
      const back = ranOnce();
      fs.writeFileSync(path.join(back, '.gitignore'), 'reports/\n');
      git(back, 'init', '-q');
      git(back, 'add', '.');
      git(back, 'commit', '-qm', 'the suite');
      const model = path.join(back, 'reports', modelFileName('back'));
      const ranAt = fs.statSync(model).mtime;
      const facts = { ...frozenFactsOf('back', check({ root: back }), [{ ...RUN, endedAt: ranAt.getTime() }] as never), revision: sourcesRevisionOf(gitRunner(back), [back]) };
      fs.writeFileSync(model, JSON.stringify(persistedModelOf(facts)));
      fs.utimesSync(model, ranAt, ranAt);
      return back;
    }

    it('says nothing of the sources on the commit the run read, its sources unchanged, a feature only written again since', () => {
      const back = committedThenRan();
      const feature = path.join(back, 'features', 'a.feature');
      fs.writeFileSync(feature, fs.readFileSync(feature, 'utf8'));

      expect(frameOf(served(back).render('/projects/back/execution')).sourcesChanged).toBeNull();
    });

    // The steps of the suite lie beside it, read through `steps`: git is asked of them too.
    it('says files of the suite were written since the run when its steps, outside its folder, changed and are not committed', () => {
      const back = suite('outside');
      fs.mkdirSync(path.join(back, 'suite'));
      fs.renameSync(path.join(back, 'features'), path.join(back, 'suite', 'features'));
      fs.mkdirSync(path.join(back, 'shared-steps'));
      const steps = path.join(back, 'shared-steps', 'a.steps.ts');
      fs.writeFileSync(steps, "import { Given } from '@cucumber/cucumber';\nGiven('a step', () => {});\n");
      fs.writeFileSync(path.join(back, '.gitignore'), 'reports/\n');
      git(back, 'init', '-q');
      git(back, 'add', '.');
      git(back, 'commit', '-qm', 'the suite');
      const launch = launchOf(back, { root: 'suite', rootGiven: true, steps: '../shared-steps' });
      fs.mkdirSync(path.join(back, 'reports'));
      const ranAt = later(-60);
      const run = { ...RUN, endedAt: ranAt.getTime() };
      fs.writeFileSync(launch.runFile, JSON.stringify(runFileOf([run] as never)));
      const facts = { ...frozenFactsOf('outside', check({ root: launch.root }), [run] as never), revision: sourcesRevisionOf(gitRunner(back), suiteSourcesOf({ root: launch.root, project: back })) };
      const model = path.join(path.dirname(launch.runFile), modelFileName('outside'));
      fs.writeFileSync(model, JSON.stringify(persistedModelOf(facts)));
      for (const file of [launch.runFile, model]) fs.utimesSync(file, ranAt, ranAt);
      fs.writeFileSync(steps, "import { Given } from '@cucumber/cucumber';\nGiven('a step', () => {});\nGiven('another step', () => {});\n");
      const server = hub();
      server.confide(launch);

      expect(frameOf(server.render(`/projects/${launch.name}/execution`)).sourcesChanged).not.toBeNull();
    });

    it('says files of the suite were written since the run when one changed and is not committed', () => {
      const back = committedThenRan();
      edited(back);

      expect(frameOf(served(back).render('/projects/back/execution')).sourcesChanged).toEqual({ analysis: '/projects/back/analyse' });
    });
  });

  it('leaves the analysis to the sources as they are now', () => {
    const back = ranOnce();
    edited(back);

    expect(served(back).render('/projects/back/analyse')).toContain('Added since');
  });

  it('still shows a run that froze no model, rebuilt from its run file', () => {
    const back = ranOnce();
    fs.rmSync(path.join(back, 'reports', modelFileName('back')));

    expect(Object.keys(embeddedModel(served(back).render('/projects/back/execution')).execution.byScenario)).toEqual(['features/a.feature:3|In back']);
  });

  it('embeds the model the store and the static site render, the same run giving the same report', () => {
    const back = ranOnce();
    const frozen = JSON.parse(fs.readFileSync(path.join(back, 'reports', modelFileName('back')), 'utf8'));

    expect(embeddedModel(served(back).render('/projects/back/execution'))).toEqual(embeddedModel(renderFromModel(frozen)));
  });

  it('rebuilds, for a run that froze no model, the model the run would have frozen', () => {
    const back = ranOnce();
    const fromModel = embeddedModel(served(back).render('/projects/back/execution'));
    fs.rmSync(path.join(back, 'reports', modelFileName('back')));

    expect(embeddedModel(served(back).render('/projects/back/execution'))).toEqual(fromModel);
  });

  it('keeps the buttons that write the configuration and declare the sequence trace', () => {
    const page = served(ranOnce()).render('/projects/back/execution');

    expect([pageFactsIn(page).domainTagsAddress, pageFactsIn(page).sequenceDeclarationAddress]).toEqual([
      '/__semantic-cucumber/domain-tags/back',
      '/__semantic-cucumber/sequence-trace/back',
    ]);
  });
});

describe('the control routes that read a body, handed one that is not JSON', () => {
  const ROUTES_READING_A_BODY = [
    '/presence',
    '/domain-tags/orders',
    '/history-changes/orders',
    '/applications',
    '/applications/refused',
    '/hub',
    '/hub/publish',
    '/hub/fetch',
    '/hub/news',
    '/hub/guide',
    '/hub/wire',
    '/hub/diagnose',
    '/projects/forget',
    '/projects/remember',
    '/projects',
  ];

  it.each(ROUTES_READING_A_BODY)('%s answers 400 instead of throwing', async (route) => {
    const answer = hub().control(`/__semantic-cucumber${route}`, 'POST');

    expect(answer).toBeDefined();
    expect(await answer?.('not json')).toMatchObject({ status: 400 });
  });
});

