import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { ProjectStore } from '../../../src/workspace/history/project-store';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { canSymlink } from '../../fixtures/symlinks';
import { gitWithoutPrompt } from '../../../src/workspace/sharing/git-runner';
import { belongsTo, storesUnder } from '../../../src/workspace/sharing/collected-stores';
import { collectIntoHub, missingPushing, pushingUrl } from '../../../src/workspace/sharing/hub-collect';
import { publishToHub } from '../../../src/workspace/sharing/publication/hub-publication';
import { bareRepository, cloned, scratch, storeWith } from './hub-fixtures';

let root: string;

beforeEach(() => {
  root = scratch();
});

afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true });
});

const shop = { kind: 'application' as const, name: 'shop' };
const commits = (clone: string, project: string): string[] =>
  fs.readFileSync(path.join(clone, 'projects', project, 'history', 'main.jsonl'), 'utf8').trim().split('\n').map((line) => JSON.parse(line).revision.commit).sort();

/** The results repository as its pipeline checks it out: published once, so it holds `hub.json`. */
function resultsRepository(): { repository: string; checkout: string } {
  const repository = bareRepository(root, 'ti-results.git');
  publishToHub({ url: repository, descriptor: shop, projects: ['orders'], store: storeWith(root, 'orders', ['o1'], 'shop') }, gitWithoutPrompt);
  return { repository, checkout: cloned(repository, root) };
}

/** The artifacts of a pipeline, as GitLab lays them for the last job: the store where each run wrote it. */
function artifacts(...jobs: { name: string; commits: string[]; application?: string }[]): string {
  const folder = path.join(root, 'artifacts');
  jobs.forEach((job, index) => {
    const store = storeWith(root, job.name, job.commits, job.application);
    const target = path.join(folder, String(index), job.name, 'reports', 'store');
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.cpSync(store.root, target, { recursive: true });
  });
  return folder;
}

describe('the stores CI jobs left', () => {
  it('are found wherever the artifacts put them, not inside dependencies', () => {
    const folder = artifacts({ name: 'orders', commits: ['o2'] }, { name: 'inventory', commits: ['i1'] });
    fs.mkdirSync(path.join(folder, '0', 'node_modules', 'x', 'projects', 'p'), { recursive: true });

    expect(storesUnder(folder).map((store) => path.relative(folder, store)).sort()).toEqual(['0/orders/reports/store', '1/inventory/reports/store']);
  });

  it("belong to a repository when they are its application's services, or the project it is for", () => {
    expect(belongsTo(shop, { id: 'orders', name: 'orders', application: 'shop' })).toBe(true);
    expect(belongsTo(shop, { id: 'orders', name: 'orders' })).toBe(false);
  });

  it('belong to the repository of a project by its id, whatever the project is called since', () => {
    const orders = { kind: 'project', name: 'Orders', id: 'k3v9x2mq4tza' } as const;

    expect(belongsTo(orders, { id: 'k3v9x2mq4tza', name: 'Commandes' })).toBe(true);
    expect(belongsTo(orders, { id: 'z8w1', name: 'Orders' })).toBe(false);
  });
});

describe('collecting into the results repository', () => {
  it("publishes every job's results beside what the repository held", () => {
    const { repository, checkout } = resultsRepository();
    const folder = artifacts({ name: 'orders', commits: ['o2'], application: 'shop' }, { name: 'inventory', commits: ['i1'], application: 'shop' });

    const collected = collectIntoHub({ folders: [folder], repository: checkout, url: repository }, gitWithoutPrompt);

    expect(collected).toMatchObject({ outcome: 'published', name: 'shop', stores: 2, pushed: true, projects: 2 });
    const clone = cloned(repository, root);
    expect(commits(clone, 'orders')).toEqual(['o1', 'o2']);
    expect(commits(clone, 'inventory')).toEqual(['i1']);
  });

  it('gives the repository of a project the name the project has now', () => {
    const repository = bareRepository(root, 'orders-results.git');
    publishToHub({ url: repository, descriptor: { kind: 'project', name: 'Orders', id: 'orders' }, projects: ['orders'], store: storeWith(root, 'orders', ['o1']) }, gitWithoutPrompt);
    const checkout = cloned(repository, root);
    const folder = artifacts({ name: 'orders', commits: ['o2'] });
    new ProjectStore(path.join(folder, '0', 'orders', 'reports', 'store')).describe({ id: 'orders', name: 'Commandes' });

    expect(collectIntoHub({ folders: [folder], repository: checkout, url: repository }, gitWithoutPrompt)).toMatchObject({ outcome: 'published', name: 'Commandes' });

    expect(JSON.parse(fs.readFileSync(path.join(cloned(repository, root), 'hub.json'), 'utf8'))).toMatchObject({ kind: 'project', name: 'Commandes', id: 'orders' });
  });

  // Published without it, the pipeline's results would lack a suite and nobody would see it.
  it('publishes nothing at all when a later version wrote the store of one job', () => {
    const { repository, checkout } = resultsRepository();
    const folder = artifacts({ name: 'orders', commits: ['o2'], application: 'shop' }, { name: 'inventory', commits: ['i1'], application: 'shop' });
    fs.writeFileSync(path.join(folder, '1', 'inventory', 'reports', 'store', 'format.json'), JSON.stringify({ format: 99 }));

    expect(() => collectIntoHub({ folders: [folder], repository: checkout, url: repository }, gitWithoutPrompt)).toThrow(expect.objectContaining({ refusal: 'newer-job-store' }));

    expect(commits(cloned(repository, root), 'orders')).toEqual(['o1']);
  });

  it('finds, to refuse it, a store a later version laid out in a way this one does not recognize', () => {
    const { repository, checkout } = resultsRepository();
    const folder = artifacts({ name: 'orders', commits: ['o2'], application: 'shop' });
    const later = path.join(folder, '1', 'store');
    fs.mkdirSync(later, { recursive: true });
    fs.writeFileSync(path.join(later, 'format.json'), JSON.stringify({ format: 99 }));

    expect(() => collectIntoHub({ folders: [folder], repository: checkout, url: repository }, gitWithoutPrompt)).toThrow(expect.objectContaining({ refusal: 'newer-job-store' }));
  });

  it('writes nothing in a repository a later version wrote', () => {
    const { repository, checkout } = resultsRepository();
    const folder = artifacts({ name: 'orders', commits: ['o2'], application: 'shop' });
    fs.writeFileSync(path.join(checkout, 'format.json'), JSON.stringify({ format: 99 }));

    expect(() => collectIntoHub({ folders: [folder], repository: checkout, url: repository }, gitWithoutPrompt)).toThrow(expect.objectContaining({ refusal: 'newer-format' }));
  });

  it("turns away a project of another application, and publishes nothing when only such remain", () => {
    const { repository, checkout } = resultsRepository();
    const folder = artifacts({ name: 'billing', commits: ['b1'], application: 'other' });

    const collected = collectIntoHub({ folders: [folder], repository: checkout, url: repository }, gitWithoutPrompt);

    expect(collected).toEqual({ outcome: 'nothing', name: 'shop', foreign: ['billing'], leftOut: [] });
    expect(fs.existsSync(path.join(cloned(repository, root), 'projects', 'billing'))).toBe(false);
  });

  it('refuses a folder that is no results repository', () => {
    const folder = artifacts({ name: 'orders', commits: ['o2'], application: 'shop' });
    const elsewhere = path.join(root, 'elsewhere');
    fs.mkdirSync(elsewhere);
    fs.writeFileSync(path.join(elsewhere, 'package.json'), '{}');

    expect(collectIntoHub({ folders: [folder], repository: elsewhere, url: '/nowhere' }, gitWithoutPrompt)).toEqual({ outcome: 'not-a-hub' });
  });

  it('refuses a repository whose name would lead its pages out of their folder', () => {
    const { repository, checkout } = resultsRepository();
    fs.writeFileSync(path.join(checkout, 'hub.json'), JSON.stringify({ kind: 'application', name: '../../outside' }));
    const folder = artifacts({ name: 'orders', commits: ['o2'], application: '../../outside' });

    expect(collectIntoHub({ folders: [folder], repository: checkout, url: repository }, gitWithoutPrompt)).toEqual({ outcome: 'not-a-hub' });
  });

  it.skipIf(!canSymlink)('refuses results a job left with a symbolic link, writing nothing', () => {
    const { repository, checkout } = resultsRepository();
    const folder = artifacts({ name: 'orders', commits: ['o2'], application: 'shop' });
    const run = path.join(folder, '0', 'orders', 'reports', 'store', 'projects', 'orders', 'latest', 'main', 'model.json');
    const secret = path.join(root, 'secret.txt');
    fs.writeFileSync(secret, 'a secret of the runner');
    fs.rmSync(run);
    fs.symlinkSync(secret, run);
    const before = execFileSync('git', ['ls-remote', repository]).toString();

    expect(() => collectIntoHub({ folders: [folder], repository: checkout, url: repository }, gitWithoutPrompt)).toThrowError(expect.objectContaining({ refusal: 'holds-links' }));
    expect(execFileSync('git', ['ls-remote', repository]).toString()).toBe(before);
  });
});

describe("where the project's job pushes", () => {
  const gitlab = { CI_SERVER_URL: 'https://gitlab.com', CI_JOB_TOKEN: 'job' };

  it("is the results repository on the job's GitLab, with the project's job token", () => {
    expect(pushingUrl(gitlab, 'team/ti-results')).toBe('https://gitlab-ci-token:job@gitlab.com/team/ti-results.git');
  });

  it("carries the results repository's token instead when the team set one", () => {
    expect(pushingUrl({ ...gitlab, SEMANTIC_CUCUMBER_HUB_TOKEN: 'secret' }, 'team/ti-results.git')).toBe('https://oauth2:secret@gitlab.com/team/ti-results.git');
  });

  it('is none outside a CI', () => {
    expect(pushingUrl({}, 'team/ti-results')).toBeUndefined();
  });
});

describe('where a GitHub workflow pushes', () => {
  const github = { GITHUB_ACTIONS: 'true', GITHUB_SERVER_URL: 'https://github.com', GITHUB_TOKEN: 'workflow' };

  it("is the results repository on the workflow's GitHub, with the token the team set for it", () => {
    expect(pushingUrl({ ...github, SEMANTIC_CUCUMBER_HUB_TOKEN: 'secret' }, 'team/ti-results')).toBe('https://x-access-token:secret@github.com/team/ti-results.git');
  });

  it("is none without that token: the workflow's own token reaches no other repository", () => {
    expect(pushingUrl(github, 'team/ti-results')).toBeUndefined();
    expect(missingPushing(github)).toBe('token');
  });

  it('follows a GitHub Enterprise server', () => {
    expect(pushingUrl({ ...github, GITHUB_SERVER_URL: 'https://git.corp.example', SEMANTIC_CUCUMBER_HUB_TOKEN: 'secret' }, 'team/ti-results.git')).toBe('https://x-access-token:secret@git.corp.example/team/ti-results.git');
  });

  it('outside GitHub, has nowhere to push only for want of a CI', () => {
    expect(missingPushing({})).toBe('ci');
  });
});
