import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ProjectStore } from '../../../src/workspace/history/project-store';
import { gitWithoutPrompt } from '../../../src/workspace/sharing/git-runner';
import { fetchFromHub } from '../../../src/workspace/sharing/hub-fetch';
import { publishToHub } from '../../../src/workspace/sharing/publication/hub-publication';
import { HubRefused } from '../../../src/workspace/sharing/hub-refused';
import { bareRepository, pushLink, scratch, storeWith } from './hub-fixtures';

let root: string;

beforeEach(() => {
  root = scratch();
});

afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true });
});

const acme = { kind: 'application' as const, name: 'Acme' };
const commits = (store: ProjectStore, project: string): (string | null)[] => store.history.track(project, 'main').map((snapshot) => snapshot.revision.commit).sort();

/** A repository two machines published to: one ran `api`, the other `catalog`. */
function sharedRepository(): string {
  const repository = bareRepository(root);
  publishToHub({ url: repository, descriptor: acme, projects: ['api'], store: storeWith(root, 'api', ['a1', 'a2'], 'Acme') }, gitWithoutPrompt);
  publishToHub({ url: repository, descriptor: acme, projects: ['catalog'], store: storeWith(root, 'catalog', ['d1'], 'Acme') }, gitWithoutPrompt);
  return repository;
}

describe("fetching a repository's results into the machine's store", () => {
  it('brings every service the repository holds, those this machine never ran included, with their last run', () => {
    const repository = sharedRepository();
    const store = new ProjectStore(path.join(root, 'fresh-machine'));

    const fetched = fetchFromHub({ url: repository, descriptor: acme, projects: ['api', 'catalog'] }, store, gitWithoutPrompt);

    expect(fetched).toMatchObject({ added: 3, projects: 2, commit: expect.stringMatching(/^[0-9a-f]{40}$/) });
    expect(store.projects().map((project) => [project.name, project.application]).sort()).toEqual([['api', 'Acme'], ['catalog', 'Acme']]);
    expect(commits(store, 'api')).toEqual(['a1', 'a2']);
    expect(store.latest('catalog', 'main')).toBeDefined();
  });

  it("keeps what the machine ran, and brings nothing twice", () => {
    const repository = sharedRepository();
    const store = storeWith(root, 'api', ['a1', 'a2', 'a3'], 'Acme');

    expect(fetchFromHub({ url: repository, descriptor: acme, projects: ['api'] }, store, gitWithoutPrompt).added).toBe(1);
    expect(fetchFromHub({ url: repository, descriptor: acme, projects: ['api'] }, store, gitWithoutPrompt).added).toBe(0);
    expect(commits(store, 'api')).toEqual(['a1', 'a2', 'a3']);
    expect(commits(store, 'catalog')).toEqual(['d1']);
  });

  it('finds nothing in a repository nobody published to yet', () => {
    const store = new ProjectStore(path.join(root, 'fresh-machine'));

    expect(fetchFromHub({ url: bareRepository(root), descriptor: acme, projects: [] }, store, gitWithoutPrompt)).toEqual({ added: 0, projects: 0 });
    expect(store.projects()).toEqual([]);
  });

  it("refuses a repository that holds another application's results, or that cannot be reached, taking nothing", () => {
    const repository = sharedRepository();
    const store = new ProjectStore(path.join(root, 'fresh-machine'));
    const billing = { kind: 'application' as const, name: 'Billing' };

    expect(() => fetchFromHub({ url: repository, descriptor: billing, projects: [] }, store, gitWithoutPrompt)).toThrow(expect.objectContaining({ refusal: 'holds-another', said: 'application Acme' }));
    expect(() => fetchFromHub({ url: path.join(root, 'missing.git'), descriptor: acme, projects: [] }, store, gitWithoutPrompt)).toThrow(HubRefused);
    expect(store.projects()).toEqual([]);
  });
});

describe('fetching a repository written by a later version of the library', () => {
  it('is refused, the store left as it was', () => {
    const repository = sharedRepository();
    const clone = path.join(root, 'later');
    execFileSync('git', ['clone', '--quiet', repository, clone], { stdio: 'pipe' });
    fs.writeFileSync(path.join(clone, 'format.json'), JSON.stringify({ format: 2 }));
    execFileSync('git', ['add', '--all'], { cwd: clone });
    execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '--quiet', '-m', 'later version'], { cwd: clone });
    execFileSync('git', ['push', '--quiet', 'origin', 'HEAD'], { cwd: clone });
    const store = new ProjectStore(path.join(root, 'fresh-machine'));

    const fetch = () => fetchFromHub({ url: repository, descriptor: acme, projects: ['api', 'catalog'] }, store, gitWithoutPrompt);

    expect(fetch).toThrowError(expect.objectContaining({ refusal: 'newer-format' }));
    expect(store.projects()).toEqual([]);
  });
});

describe('fetching a repository that holds a symbolic link', () => {
  it('is refused, nothing of what the link points to taken into the store', () => {
    const repository = sharedRepository();
    const secret = path.join(root, 'secret.txt');
    fs.writeFileSync(secret, 'a secret of this machine');
    pushLink(repository, root, 'projects/api/latest/main/run.json', secret);
    const store = new ProjectStore(path.join(root, 'fresh-machine'));

    const fetch = () => fetchFromHub({ url: repository, descriptor: acme, projects: ['api', 'catalog'] }, store, gitWithoutPrompt);

    expect(fetch).toThrowError(expect.objectContaining({ refusal: 'holds-links' }));
    expect(store.projects()).toEqual([]);
  });
});
