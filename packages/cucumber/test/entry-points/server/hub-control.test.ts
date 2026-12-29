import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { CATALOGS, createTranslator } from '../../../src/i18n';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { gitWithoutPrompt, type Git } from '../../../src/workspace/sharing/git-runner';
import { ProjectStore } from '../../../src/workspace/history/project-store';
import { choicesAmong, type ProjectChoice } from '../../../src/workspace/registry/applications/project-choices';
import { HubMemory } from '../../../src/workspace/sharing/hub-memory';
import { HubControl, type HubControlSurroundings } from '../../../src/entry-points/server/hub-control';
import { snapshot } from '../../workspace/history/history-fixtures';
import { bareRepository, cloned, refusingPushes, scratch, storeWith } from '../../workspace/sharing/hub-fixtures';
import { stepsHtmlOf } from '../../report/pages/ci-guide/steps/guide-steps-html';

const translate = createTranslator(CATALOGS.en, 'en');

let root: string;

beforeEach(() => {
  root = scratch();
});

afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true });
});

/** A project folder whose file declares what is given. */
function project(name: string, declared: Readonly<Record<string, unknown>> = {}): string {
  const folder = path.join(root, name);
  fs.mkdirSync(folder, { recursive: true });
  if (Object.keys(declared).length > 0) fs.writeFileSync(path.join(folder, 'semantic-cucumber.json'), `${JSON.stringify(declared, null, 2)}\n`);
  return folder;
}

/** A project of Marketplace whose repository a later version of the library wrote. */
function projectOnARepositoryOfALaterVersion(): string {
  const repository = bareRepository(root);
  const later = cloned(repository, root);
  fs.writeFileSync(path.join(later, 'format.json'), JSON.stringify({ format: 99 }));
  execFileSync('git', ['add', '--all'], { cwd: later });
  execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '--quiet', '-m', 'later version'], { cwd: later });
  execFileSync('git', ['push', '--quiet', 'origin', 'HEAD'], { cwd: later });
  return project('api', { application: 'Marketplace', hub: repository });
}

function control(folders: readonly string[], store?: ProjectStore, build = 'build-1'): HubControl {
  return new HubControl(surroundingsOf(folders, store, build));
}

function surroundingsOf(folders: readonly string[], store?: ProjectStore, build = 'build-1'): HubControlSurroundings {
  return {
    build,
    choices: (): ProjectChoice[] => choicesAmong(folders.map((folder) => ({ path: folder, name: path.basename(folder) })), undefined),
    store: () => store,
    git: gitWithoutPrompt,
    translate: createTranslator(CATALOGS.en, 'en'),
    now: () => new Date('2026-10-07T12:00:00Z'),
  };
}

function controlOfNamed(projects: readonly { path: string; name: string }[], store?: ProjectStore): HubControl {
  return new HubControl({ ...surroundingsOf([], store), choices: (): ProjectChoice[] => choicesAmong(projects, undefined) });
}

const fileOf = (folder: string): Record<string, string> => JSON.parse(fs.readFileSync(path.join(folder, 'semantic-cucumber.json'), 'utf8'));
const answer = (reply: { status: number; body?: string }) => ({ status: reply.status, ...JSON.parse(reply.body ?? '{}') });

describe('a repository a file declares with credentials', () => {
  it('is shown without them', () => {
    const api = project('api', { application: 'Marketplace', hub: 'https://agent:s3cr3t@host/team/results.git' });

    expect(control([api], storeWith(root, 'api', ['a1'])).viewOf({ kind: 'application', name: 'Marketplace' })?.url).toBe('https://host/team/results.git');
  });

  it('is exchanged with, and named without them in what the page is answered', () => {
    const reached = 'https://agent:s3cr3t@host/team/results.git';
    const repository = bareRepository(root);
    const api = project('api', { application: 'Marketplace', hub: reached });
    const onTheDisk: Git = (args, cwd) => gitWithoutPrompt(args.map((argument) => (argument === reached ? repository : argument)), cwd);
    const exchanging = new HubControl({ ...surroundingsOf([api], storeWith(root, 'api', ['a1'])), git: onTheDisk });
    const owner = { kind: 'application', name: 'Marketplace' };

    expect([answer(exchanging.publish({ owner })), answer(exchanging.fetch({ owner }))]).toMatchObject([
      { status: 200, url: 'https://host/team/results.git' },
      { status: 200, url: 'https://host/team/results.git' },
    ]);
  });

  it('is shown without them when its address is refused', () => {
    const api = project('api', { application: 'Marketplace', hub: 'https://agent:s3cr3t@host/not a path' });

    expect(control([api]).viewOf({ kind: 'application', name: 'Marketplace' })?.refused?.address).toBe('https://host/not a path');
  });
});

describe("associating a repository from the pages", () => {
  it('refuses an address that holds credentials, which the project would commit', () => {
    const api = project('api', { application: 'Marketplace' });
    const asked: string[] = [];
    const surroundings = { ...surroundingsOf([api]), git: ((args) => (asked.push(args[0]!), { ok: true, stdout: '', stderr: '' })) as Git };

    const reply = answer(new HubControl(surroundings).associate({ owner: { kind: 'application', name: 'Marketplace' }, url: 'https://agent:s3cr3t@host/team/results.git' }));

    expect(reply).toMatchObject({ status: 409, said: translate('hub.refusal.credentials') });
    expect(fileOf(api)).toEqual({ application: 'Marketplace' });
    expect(asked).toEqual([]);
  });

  it("writes it in the file of every service of the application, once its access is read", () => {
    const repository = bareRepository(root);
    const api = project('api', { application: 'Marketplace' });
    const catalog = project('catalog', { application: 'Marketplace' });
    const tool = project('tool');

    const reply = answer(control([api, catalog, tool]).associate({ owner: { kind: 'application', name: 'Marketplace' }, url: repository }));

    expect(reply.written.map((file: { project: string }) => file.project)).toEqual(['api', 'catalog']);
    expect(fileOf(api)).toEqual({ application: 'Marketplace', hub: repository });
    expect(fs.existsSync(path.join(tool, 'semantic-cucumber.json'))).toBe(false);
    expect(control([api, catalog]).viewOf({ kind: 'application', name: 'Marketplace' })).toEqual({ url: repository, conflicting: false, missing: [] });
  });

  it('lists only the files it changed: a service already declaring the repository is left out, its file untouched', () => {
    const repository = bareRepository(root);
    const api = project('api', { application: 'Marketplace', hub: repository });
    const catalog = project('catalog', { application: 'Marketplace' });
    const before = fs.statSync(path.join(api, 'semantic-cucumber.json')).mtimeMs;

    const reply = answer(control([api, catalog]).associate({ owner: { kind: 'application', name: 'Marketplace' }, url: repository }));

    expect(reply.written.map((file: { project: string }) => file.project)).toEqual(['catalog']);
    expect(fs.statSync(path.join(api, 'semantic-cucumber.json')).mtimeMs).toBe(before);
  });

  it('writes nothing when the repository cannot be reached, and says what to do', () => {
    const api = project('api', { application: 'Marketplace' });

    const reply = answer(control([api]).associate({ owner: { kind: 'application', name: 'Marketplace' }, url: path.join(root, 'missing.git') }));

    expect(reply.status).toBe(409);
    expect(reply.said).toBe('No repository at this URL, or not one you may see: check the URL and your access rights.');
    expect(fileOf(api)).toEqual({ application: 'Marketplace' });
  });

  it('lets a project of no application join one on the way, the application first in its file', () => {
    const repository = bareRepository(root);
    const api = project('api', { application: 'Marketplace' });
    const user = project('user', { root: 'test' });
    const reply = answer(control([api, user]).associate({ owner: { kind: 'project', id: 'user', joining: 'Marketplace' }, url: repository }));

    expect(reply.written).toHaveLength(2);
    expect(fs.readFileSync(path.join(user, 'semantic-cucumber.json'), 'utf8')).toBe(`{\n  "application": "Marketplace",\n  "hub": "${repository}",\n  "root": "test"\n}\n`);
  });

  it('refuses to join an application its pages cannot be written under, and writes in no file', () => {
    const repository = bareRepository(root);
    const user = project('user', { root: 'test' });

    const reply = answer(control([user]).associate({ owner: { kind: 'project', id: 'user', joining: 'Market // B2B' }, url: repository }));

    expect(reply.status).toBe(409);
    expect(reply.said).toContain('Market // B2B');
    expect(fileOf(user)).toEqual({ root: 'test' });
  });

  it('takes the repository out when the URL is emptied', () => {
    const api = project('api', { application: 'Marketplace', hub: 'git@a:x.git' });

    control([api]).associate({ owner: { kind: 'application', name: 'Marketplace' }, url: '' });

    expect(fileOf(api)).toEqual({ application: 'Marketplace' });
  });

  it('says which services declare another repository, or none yet', () => {
    const api = project('api', { application: 'Marketplace', hub: 'git@a:x.git' });
    const catalog = project('catalog', { application: 'Marketplace', hub: 'git@a:x.git' });
    const front = project('front', { application: 'Marketplace' });
    const notifications = project('notifications', { application: 'Marketplace', hub: 'git@b:y.git' });

    expect(control([api, catalog, front]).viewOf({ kind: 'application', name: 'Marketplace' })).toEqual({ url: 'git@a:x.git', conflicting: false, missing: ['front'] });
    expect(control([api, catalog, notifications]).viewOf({ kind: 'application', name: 'Marketplace' })?.conflicting).toBe(true);
  });
});

describe('publishing from the pages', () => {
  it("sends the application's services from the store, and remembers when", () => {
    const repository = bareRepository(root);
    const api = project('api', { application: 'Marketplace', hub: repository });
    const store = storeWith(root, 'api', ['a1']);

    const reply = answer(control([api], store).publish({ owner: { kind: 'application', name: 'Marketplace' } }));

    expect(reply).toMatchObject({ status: 200, pushed: true, projects: 1, url: repository });
    expect(fs.existsSync(path.join(cloned(repository, root), 'projects', 'api', 'project.json'))).toBe(true);
    expect(control([api], store).viewOf({ kind: 'application', name: 'Marketplace' })?.publishedAt).toEqual(new Date('2026-10-07T12:00:00Z'));
  });

  it('sends a scoped service from the store under its id, not under its name', () => {
    const repository = bareRepository(root);
    const api = { path: project('api', { application: 'Marketplace', hub: repository }), name: '@acme/api' };
    // '@acme/api': leading @ dropped, '/' becomes a dash.
    const store = storeWith(root, 'acme-api', ['a1']);

    const reply = answer(controlOfNamed([api], store).publish({ owner: { kind: 'application', name: 'Marketplace' } }));

    expect(reply).toMatchObject({ status: 200, pushed: true, projects: 1 });
    expect(fs.existsSync(path.join(cloned(repository, root), 'projects', 'acme-api', 'project.json'))).toBe(true);
  });

  it('publishes and fetches nothing for an application with a service whose id cannot be read, and names its folder', () => {
    const repository = bareRepository(root);
    const api = project('api', { application: 'Marketplace', hub: repository });
    const front = project('front');
    fs.writeFileSync(path.join(front, 'semantic-cucumber.json'), JSON.stringify({ application: 'Marketplace', hub: repository, project: { id: 'front 1' } }));
    const owner = { kind: 'application', name: 'Marketplace' };
    const exchanging = control([api, front], storeWith(root, 'api', ['a1'], 'Marketplace'));

    for (const reply of [exchanging.publish({ owner }), exchanging.fetch({ owner })]) {
      expect(reply.status).toBe(409);
      expect(JSON.stringify(answer(reply))).toContain(front);
    }
    expect(fs.readdirSync(cloned(repository, root))).toEqual(['.git']);
  });

  it('publishes once a service two folders hold, and associates the repository in both', () => {
    const repository = bareRepository(root);
    const work = project(path.join('work', 'api'), { application: 'Marketplace' });
    const exported = project(path.join('exports', 'api'), { application: 'Marketplace' });
    const owner = { kind: 'application' as const, name: 'Marketplace' };
    const store = storeWith(root, 'api', ['a1']);
    control([work, exported], store).associate({ owner, url: repository });

    const reply = answer(control([work, exported], store).publish({ owner }));

    expect(reply).toMatchObject({ status: 200, pushed: true, projects: 1 });
    expect([fileOf(work).hub, fileOf(exported).hub]).toEqual([repository, repository]);
  });

  it('says a repository a later version of the library wrote is left alone, and what to do', () => {
    const api = projectOnARepositoryOfALaterVersion();

    const reply = answer(control([api], storeWith(root, 'api', ['a1'])).publish({ owner: { kind: 'application', name: 'Marketplace' } }));

    expect(reply).toMatchObject({ status: 409, said: 'A more recent version of semantic-cucumber wrote this repository: nothing was written to it, nothing fetched from it. Update semantic-cucumber in this project.' });
  });

  it("sends the page git's own words under a refusal of the server, the reason being the server's", () => {
    const repository = bareRepository(root);
    refusingPushes(repository, 'commits must reference a ticket');
    const api = project('api', { application: 'Marketplace', hub: repository });

    const reply = answer(control([api], storeWith(root, 'api', ['a1'])).publish({ owner: { kind: 'application', name: 'Marketplace' } }));

    expect(reply).toMatchObject({ status: 409, detail: expect.stringContaining('commits must reference a ticket') });
  });

  // Only a publication that went through dates the exchange and remembers the head of the repository: after a refusal
  // the page still offers the first publication, and still hears of the results the repository holds.
  it('after a refused publication, still offers the first one and still hears of what the repository holds', () => {
    const api = projectOnARepositoryOfALaterVersion();
    const store = storeWith(root, 'api', ['a1']);
    const owner = { kind: 'application' as const, name: 'Marketplace' };

    expect(answer(control([api], store).publish({ owner }))).toMatchObject({ status: 409 });

    const view = control([api], store).viewOf(owner);
    expect(view?.publishedAt).toBeUndefined();
    expect(view?.pending).toBe('first');
    expect(answer(control([api], store).news({ owner })).news).toBe('first');
  });

  it("fetches the application's repository into the store, and remembers when", () => {
    const repository = bareRepository(root);
    const api = project('api', { application: 'Marketplace', hub: repository });
    control([api], storeWith(root, 'api', ['a1'])).publish({ owner: { kind: 'application', name: 'Marketplace' } });
    const machine = storeWith(root, 'api', ['b1']);

    const reply = answer(control([api], machine).fetch({ owner: { kind: 'application', name: 'Marketplace' } }));

    expect(reply).toMatchObject({ status: 200, added: 1, projects: 1, url: repository });
    expect(control([api], machine).viewOf({ kind: 'application', name: 'Marketplace' })?.fetchedAt).toEqual(new Date('2026-10-07T12:00:00Z'));
  });

  it('has nothing left to publish once it published, until another build would render the pages', () => {
    const repository = bareRepository(root);
    const api = project('api', { application: 'Marketplace', hub: repository });
    const store = storeWith(root, 'api', ['a1']);
    const owner = { kind: 'application' as const, name: 'Marketplace' };
    const site = (clone: string): void => fs.writeFileSync(path.join(clone, 'pages.html'), 'pages');
    expect(control([api], store).viewOf(owner)?.pending).toBe('first');

    new HubControl({ ...surroundingsOf([api], store), site }).publish({ owner, pages: true });

    expect(control([api], store).viewOf(owner)?.pending).toBeUndefined();
    expect(control([api], store, 'build-2').viewOf(owner)?.pending).toBe('library');
  });

  it('has no pages to render again with another build when only the results went', () => {
    const repository = bareRepository(root);
    const api = project('api', { application: 'Marketplace', hub: repository });
    const store = storeWith(root, 'api', ['a1']);
    const owner = { kind: 'application' as const, name: 'Marketplace' };

    control([api], store).publish({ owner });

    expect(control([api], store, 'build-2').viewOf(owner)?.pending).toBeUndefined();
  });

  it('tells the page what the repository chose for its pages, when a colleague associates it', () => {
    const repository = bareRepository(root);
    const api = project('api', { application: 'Marketplace', hub: repository });
    const owner = { kind: 'application' as const, name: 'Marketplace' };
    control([api], storeWith(root, 'api', ['a1'])).publish({ owner, pages: true });

    expect(answer(control([api]).associate({ owner, url: repository }))).toMatchObject({ status: 200, publishesPages: true });
  });

  it('refuses before any repository is associated, and where no results are kept', () => {
    const api = project('api', { application: 'Marketplace' });
    const declared = project('declared', { application: 'Billing', hub: 'git@a:x.git' });

    expect(answer(control([api], storeWith(root, 'api', ['a1'])).publish({ owner: { kind: 'application', name: 'Marketplace' } })).said).toBe('No repository is associated yet: associate one first.');
    expect(answer(control([declared]).publish({ owner: { kind: 'application', name: 'Billing' } })).status).toBe(409);
    expect(answer(control([declared]).fetch({ owner: { kind: 'application', name: 'Billing' } })).status).toBe(409);
  });
});

describe('a repository address its file declares and the rule refuses', () => {
  const marketplace = { owner: { kind: 'application', name: 'Marketplace' } } as const;

  it('is never given to git: the page hears of no news, and publishing there is refused', () => {
    const api = project('api', { application: 'Marketplace', hub: '--upload-pack=touch /tmp/marker; false #' });
    const calls: (readonly string[])[] = [];
    const hubs = new HubControl({ ...surroundingsOf([api], storeWith(root, 'api', ['a1'])), git: (args, cwd) => (calls.push(args), gitWithoutPrompt(args, cwd)) });

    expect(answer(hubs.news(marketplace)).news).toBe('none');
    expect(answer(hubs.publish(marketplace)).status).toBe(409);
    expect(calls).toEqual([]);
  });
});

describe("telling a page the repository holds results this machine has not seen", () => {
  const marketplace = { owner: { kind: 'application', name: 'Marketplace' } };
  const news = (hubs: HubControl): string => answer(hubs.news(marketplace)).news;

  it('says nothing once this machine published, then that another machine published since', () => {
    const repository = bareRepository(root);
    const api = project('api', { application: 'Marketplace', hub: repository });
    const mine = storeWith(root, 'api', ['a1']);
    control([api], mine).publish(marketplace);

    expect(news(control([api], mine))).toBe('none');

    control([api], storeWith(root, 'api', ['b1'])).publish(marketplace);

    expect(news(control([api], mine))).toBe('new');
  });

  it('names the cases the repository brings beyond the snapshots this machine published', () => {
    const repository = bareRepository(root);
    const api = project('api', { application: 'Marketplace', hub: repository });
    const cancel = (covered: string[]) => ({ name: 'Cancel an order', domain: 'ordering', expected: ['nominal', 'forbidden'], covered });
    const measured = (at: string, commit: string, covered: string[]) =>
      snapshot({ at, useCases: [cancel(covered)], measures: { scenarios: 2, semanticPercent: 100, cases: { covered: covered.length, total: 2 } } }, { commit });
    const storeOf = (name: string, snapshots: ReturnType<typeof measured>[]): ProjectStore => {
      const store = new ProjectStore(path.join(root, name));
      store.describe({ id: 'api', name: 'api', application: 'Marketplace' });
      snapshots.forEach((taken) => store.history.record('api', taken));
      return store;
    };
    const first = measured('2026-10-01T10:00:00.000Z', 'a1', ['nominal']);
    const mine = storeOf('mine', [first]);
    control([api], mine).publish(marketplace);
    control([api], storeOf('colleague', [first, measured('2026-10-02T10:00:00.000Z', 'b1', ['nominal', 'forbidden'])])).publish(marketplace);

    expect(answer(control([api], mine).news(marketplace))).toEqual({
      status: 200,
      news: 'new',
      cases: [{ project: 'api', moves: [{ said: 'Cancel an order: forbidden', down: false }] }],
    });
  });

  it("says the repository holds results to a machine that never fetched, and nothing once it has", () => {
    const repository = bareRepository(root);
    const api = project('api', { application: 'Marketplace', hub: repository });
    control([api], storeWith(root, 'api', ['a1'])).publish(marketplace);
    const colleague = new ProjectStore(path.join(root, 'colleague'));
    const hubs = control([api], colleague);

    expect(news(hubs)).toBe('first');

    hubs.fetch(marketplace);

    expect(news(hubs)).toBe('none');
  });

  it('says nothing of an empty repository, nor of one git cannot reach', () => {
    const empty = project('empty', { application: 'Marketplace', hub: bareRepository(root) });
    const missing = project('missing', { application: 'Billing', hub: path.join(root, 'missing.git') });
    const store = storeWith(root, 'api', ['a1']);

    expect(news(control([empty], store))).toBe('none');
    expect(answer(control([missing], store).news({ owner: { kind: 'application', name: 'Billing' } })).news).toBe('none');
  });
});

describe('the guide to feed the repository from the CI', () => {
  const RESULTS = 'git@gitlab.com:team/ti-results.git';

  /** A service in a repository cloned from GitLab, its file declaring the application and the results repository. */
  function gitlabService(): { folder: string; checkout: string } {
    const checkout = path.join(root, 'shop');
    const folder = path.join(checkout, 'orders');
    fs.mkdirSync(folder, { recursive: true });
    fs.writeFileSync(path.join(folder, 'semantic-cucumber.json'), JSON.stringify({ application: 'shop', hub: RESULTS }));
    execFileSync('git', ['init', '--quiet', checkout]);
    execFileSync('git', ['remote', 'add', 'origin', 'git@gitlab.com:team/shop.git'], { cwd: checkout });
    return { folder, checkout: fs.realpathSync(checkout) };
  }

  /** git with the results repository's address leading nowhere: the guide still shows, the collect job unknown. */
  const offline: Git = (args, cwd) => (args[0] === 'clone' ? { ok: false, stdout: '', stderr: 'unreachable' } : gitWithoutPrompt(args, cwd));
  const owner = { kind: 'application', name: 'shop' };

  it('shows the steps for the repositories of the application', () => {
    const { folder } = gitlabService();

    const reply = answer(new HubControl({ ...surroundingsOf([folder]), git: offline }).guide({ owner }));

    expect(reply.supported).toBe(true);
    expect(stepsHtmlOf(reply.steps, translate)).toContain('data-guide-step="pipeline"');
  });

  it("diagnoses a failed job's log, each cause with the step to do again, and says so of a log it does not know", () => {
    const { folder } = gitlabService();
    const hub = new HubControl({ ...surroundingsOf([folder]), git: offline });

    const pushed = answer(hub.diagnose({ owner, log: 'remote: You are not allowed to push code to protected branches on this project.' }));
    const unknown = answer(hub.diagnose({ owner, log: 'ERROR: Job failed: exit code 1' }));

    expect(pushed.diagnoses).toEqual([{ step: 'allowlist', number: 2, said: expect.stringContaining("team/ti-results refused the project's push") }]);
    expect(pushed.diagnoses[0].said).toContain('SEMANTIC_CUCUMBER_HUB_TOKEN');
    expect(pushed.diagnoses[0].said).toMatch(/Then run the failed job again in GitLab, with its ↻ \(Retry\) button/);
    expect(unknown).toMatchObject({ diagnoses: [], said: 'This log looks like no known wiring error. Keep it: it will teach this one to the guide.' });
  });

  it('wires the CI to rebuild the pages of the repository only once it publishes them', () => {
    const { folder, checkout } = gitlabService();
    const machine = new ProjectStore(path.join(root, 'machine'));
    const hub = new HubControl({ ...surroundingsOf([folder], machine), git: offline });
    const jobs = () => fs.readFileSync(path.join(checkout, '.gitlab-ci.yml'), 'utf8');

    hub.wire({ owner, root: checkout });
    expect(jobs()).not.toContain('semantic-cucumber-pages:');
    new HubMemory(machine.root).remember(RESULTS, { pages: true });
    hub.wire({ owner, root: checkout });
    expect(jobs()).toContain('semantic-cucumber-pages:');
  });

  it('adds the results job to a repository it listed, and nowhere else', () => {
    const { folder, checkout } = gitlabService();
    const hub = new HubControl({ ...surroundingsOf([folder]), git: offline });

    const elsewhere = answer(hub.wire({ owner, root: root }));
    const wired = answer(hub.wire({ owner, root: checkout }));

    expect(elsewhere.status).toBe(404);
    expect(wired).toMatchObject({ status: 200, added: true });
    expect(wired.said).toBe(`Added to ${path.basename(checkout)}/.gitlab-ci.yml: read it, then commit and push.`);
    expect(fs.readFileSync(path.join(checkout, '.gitlab-ci.yml'), 'utf8')).toContain('history collect --into team/ti-results');
    expect(fs.existsSync(path.join(root, '.gitlab-ci.yml'))).toBe(false);
  });

  it('writes the results workflow of a code repository on GitHub, once a workflow of its uploads the reports', () => {
    const checkout = path.join(root, 'github-shop');
    const folder = path.join(checkout, 'orders');
    fs.mkdirSync(path.join(checkout, '.github', 'workflows'), { recursive: true });
    fs.mkdirSync(folder, { recursive: true });
    fs.writeFileSync(path.join(folder, 'semantic-cucumber.json'), JSON.stringify({ application: 'shop', hub: 'git@github.com:team/ti-results.git' }));
    fs.writeFileSync(path.join(checkout, '.github', 'workflows', 'ti.yml'), 'name: ti\njobs:\n  ti:\n    steps:\n      - with:\n          path: orders/reports/\n');
    execFileSync('git', ['init', '--quiet', checkout]);
    execFileSync('git', ['remote', 'add', 'origin', 'git@github.com:team/shop.git'], { cwd: checkout });
    const hub = new HubControl({ ...surroundingsOf([folder]), git: offline });

    const guide = answer(hub.guide({ owner }));
    const wired = answer(hub.wire({ owner, root: fs.realpathSync(checkout) }));

    expect(stepsHtmlOf(guide.steps, translate)).toContain('data-guide-step="token"');
    expect(wired).toMatchObject({ status: 200, added: true });
    expect(wired.said).toBe('github-shop/.github/workflows/semantic-cucumber-results.yml written: read it over, then commit and push to the default branch.');
    expect(fs.readFileSync(path.join(checkout, '.github', 'workflows', 'semantic-cucumber-results.yml'), 'utf8')).toContain('history collect --into team/ti-results');
  });

  it('is not offered for a repository neither on GitLab nor on GitHub', () => {
    const repository = bareRepository(root);
    const api = project('api', { application: 'shop', hub: repository });

    expect(answer(control([api]).guide({ owner }))).toEqual({ status: 200, supported: false });
  });
});

describe('a project whose id was copied from a project of another repository', () => {
  it('has nothing to publish, and is refused before the results of that project leave the machine', () => {
    const hub = bareRepository(root, 'billing-results.git');
    const billing = project('billing', { hub, project: { id: 'orders', name: 'Billing' } });
    const git = (...args: string[]) => execFileSync('git', ['-C', billing, '-c', 'user.name=t', '-c', 'user.email=t@t', ...args]);
    git('init', '--quiet');
    git('remote', 'add', 'origin', 'git@example.com:shop/billing.git');
    git('commit', '--quiet', '--allow-empty', '-m', 'first');
    const store = storeWith(root, 'orders', ['o1']);
    store.describe({ id: 'orders', name: 'Orders', roots: ['r1'], repository: 'git@example.com:shop/orders.git' });
    const owner = { kind: 'project' as const, id: choicesAmong([{ path: billing, name: 'billing' }], undefined)[0]!.id };

    expect(control([billing], store).viewOf(owner)?.pending).toBeUndefined();
    expect(answer(control([billing], store).publish({ owner } as never))).toMatchObject({ status: 409, said: expect.stringContaining('Orders (git@example.com:shop/orders.git)') });
    expect(execFileSync('git', ['-C', hub, 'branch', '--list'], { encoding: 'utf8' })).toBe('');
  });
});
