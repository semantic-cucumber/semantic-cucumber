import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ProjectStore } from '../../../../src/workspace/history/project-store';
import { gitWithoutPrompt, type Git } from '../../../../src/workspace/sharing/git-runner';
import { inspectHub } from '../../../../src/workspace/sharing/hub-access';
import { publishToHub } from '../../../../src/workspace/sharing/publication/hub-publication';
import { HubRefused } from '../../../../src/workspace/sharing/hub-refused';
import { snapshot } from '../../history/history-fixtures';
import { bareRepository, cloned, pushLink, scratch, storeWith } from '../hub-fixtures';

let root: string;

beforeEach(() => {
  root = scratch();
});

afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true });
});

const marketplace = { kind: 'application' as const, name: 'Marketplace' };
const lines = (clone: string, project: string): string[] => fs.readFileSync(path.join(clone, 'projects', project, 'history', 'main.jsonl'), 'utf8').trim().split('\n').map((line) => JSON.parse(line).revision.commit);

describe('publishing a store to the repository of its application', () => {
  it('fills an empty repository with the projects, their histories and last runs, and what it holds', () => {
    const repository = bareRepository(root);
    const store = storeWith(root, 'orders', ['a1', 'a2'], 'Marketplace');

    const published = publishToHub({ url: repository, descriptor: marketplace, projects: ['orders'], store }, gitWithoutPrompt);

    const clone = cloned(repository, root);
    expect(published).toMatchObject({ pushed: true, projects: 1 });
    expect(JSON.parse(fs.readFileSync(path.join(clone, 'hub.json'), 'utf8'))).toEqual(marketplace);
    expect(lines(clone, 'orders')).toEqual(['a1', 'a2']);
    expect(JSON.parse(fs.readFileSync(path.join(clone, 'projects', 'orders', 'latest', 'main', 'model.json'), 'utf8')).commit).toBe('a2');
    expect(JSON.parse(fs.readFileSync(path.join(clone, 'projects', 'orders', 'project.json'), 'utf8')).application).toBe('Marketplace');
  });

  it('adds what another machine published rather than erasing it, and commits nothing when nothing is new', () => {
    const repository = bareRepository(root);
    publishToHub({ url: repository, descriptor: marketplace, projects: ['orders'], store: storeWith(root, 'orders', ['a1', 'a2']) }, gitWithoutPrompt);

    const other = storeWith(root, 'orders', ['a1', 'a3']);
    publishToHub({ url: repository, descriptor: marketplace, projects: ['orders'], store: other }, gitWithoutPrompt);
    const again = publishToHub({ url: repository, descriptor: marketplace, projects: ['orders'], store: other }, gitWithoutPrompt);

    expect(lines(cloned(repository, root), 'orders').sort()).toEqual(['a1', 'a2', 'a3']);
    expect(again.pushed).toBe(false);
  });

  it('does not add again a snapshot of a modified tree it already published', () => {
    const repository = bareRepository(root);
    const store = storeWith(root, 'orders', ['a1']);
    store.history.record('orders', snapshot({ at: '2026-10-05T10:00:00.000Z' }, { commit: 'a1', branch: 'main', dirty: true }));
    publishToHub({ url: repository, descriptor: marketplace, projects: ['orders'], store }, gitWithoutPrompt);

    const again = publishToHub({ url: repository, descriptor: marketplace, projects: ['orders'], store }, gitWithoutPrompt);

    expect(again.pushed).toBe(false);
    expect(lines(cloned(repository, root), 'orders')).toEqual(['a1', 'a1']);
  });

  it('replays a push another machine got in first, from a fresh clone, losing neither', () => {
    const repository = bareRepository(root);
    publishToHub({ url: repository, descriptor: marketplace, projects: ['orders'], store: storeWith(root, 'orders', ['a1']) }, gitWithoutPrompt);
    let raced = false;
    const racing: Git = (args, cwd) => {
      if (args[0] === 'push' && !raced) {
        raced = true;
        publishToHub({ url: repository, descriptor: marketplace, projects: ['inventory'], store: storeWith(root, 'inventory', ['d1']) }, gitWithoutPrompt);
      }
      return gitWithoutPrompt(args, cwd);
    };

    const published = publishToHub({ url: repository, descriptor: marketplace, projects: ['orders'], store: storeWith(root, 'orders', ['a1', 'a2']) }, racing);

    const clone = cloned(repository, root);
    expect(published.pushed).toBe(true);
    expect(lines(clone, 'orders')).toEqual(['a1', 'a2']);
    expect(lines(clone, 'inventory')).toEqual(['d1']);
  });

  it("says git could not commit here — a hook, a signature, no identity — rather than blaming the repository", () => {
    const repository = bareRepository(root);
    const refusingCommits: Git = (args, cwd) => (args.includes('commit') ? { ok: false, stdout: '', stderr: 'pre-commit hook declined the commit\n' } : gitWithoutPrompt(args, cwd));

    const publishing = () => publishToHub({ url: repository, descriptor: marketplace, projects: ['orders'], store: storeWith(root, 'orders', ['a1']) }, refusingCommits);

    expect(publishing).toThrow(expect.objectContaining({ refusal: 'commit-failed', said: 'pre-commit hook declined the commit' }));
  });

  it('says the repository kept moving when every push lost the race, rather than calling its host unreachable', () => {
    const repository = bareRepository(root);
    publishToHub({ url: repository, descriptor: marketplace, projects: ['orders'], store: storeWith(root, 'orders', ['a1']) }, gitWithoutPrompt);
    let other = 0;
    const alwaysRacing: Git = (args, cwd) => {
      if (args[0] === 'push') {
        other += 1;
        publishToHub({ url: repository, descriptor: marketplace, projects: ['inventory'], store: storeWith(root, 'inventory', [`d${other}`]) }, gitWithoutPrompt);
      }
      return gitWithoutPrompt(args, cwd);
    };

    const publishing = () => publishToHub({ url: repository, descriptor: marketplace, projects: ['orders'], store: storeWith(root, 'orders', ['a1', 'a2']) }, alwaysRacing);

    expect(publishing).toThrow(expect.objectContaining({ refusal: 'kept-moving' }));
  });

  it('refuses a repository that holds another application, writing nothing', () => {
    const repository = bareRepository(root);
    publishToHub({ url: repository, descriptor: { kind: 'application', name: 'Billing' }, projects: ['invoices'], store: storeWith(root, 'invoices', ['i1']) }, gitWithoutPrompt);

    const publishing = () => publishToHub({ url: repository, descriptor: marketplace, projects: ['orders'], store: storeWith(root, 'orders', ['a1']) }, gitWithoutPrompt);

    expect(publishing).toThrow(HubRefused);
    expect(fs.existsSync(path.join(cloned(repository, root), 'projects', 'orders'))).toBe(false);
  });

  it("turns a lone project's repository into its application's, nothing moved", () => {
    const repository = bareRepository(root);
    publishToHub({ url: repository, descriptor: { kind: 'project', name: 'customers' }, projects: ['customers'], store: storeWith(root, 'customers', ['u1']) }, gitWithoutPrompt);
    const store = new ProjectStore(path.join(root, 'both'));
    for (const name of ['customers', 'orders']) {
      const single = storeWith(root, name, [`${name}-1`]);
      fs.cpSync(single.folderOf(name), store.folderOf(name), { recursive: true });
    }

    publishToHub({ url: repository, descriptor: marketplace, projects: ['customers', 'orders'], store }, gitWithoutPrompt);

    const clone = cloned(repository, root);
    expect(JSON.parse(fs.readFileSync(path.join(clone, 'hub.json'), 'utf8'))).toEqual(marketplace);
    expect(lines(clone, 'customers')).toEqual(['u1', 'customers-1']);
    expect(lines(clone, 'orders')).toEqual(['orders-1']);
  });
});

describe('the pages a publication carries', () => {
  /** A site writer whose pages say `content`: the same data rendered by the same library gives the same pages. */
  const siteSaying = (content: string) => (clone: string): void => {
    fs.mkdirSync(path.join(clone, 'public'), { recursive: true });
    fs.writeFileSync(path.join(clone, 'public', 'index.html'), content);
  };

  it('writes them with the data, and commits nothing when they come out the same', () => {
    const repository = bareRepository(root);
    const store = storeWith(root, 'orders', ['a1']);

    publishToHub({ url: repository, descriptor: marketplace, projects: ['orders'], store, site: siteSaying('pages') }, gitWithoutPrompt);
    const again = publishToHub({ url: repository, descriptor: marketplace, projects: ['orders'], store, site: siteSaying('pages') }, gitWithoutPrompt);

    expect(again.pushed).toBe(false);
    expect(fs.readFileSync(path.join(cloned(repository, root), 'public', 'index.html'), 'utf8')).toBe('pages');
  });

  it('sends pages a newer library renders otherwise, though no data moved', () => {
    const repository = bareRepository(root);
    const store = storeWith(root, 'orders', ['a1']);
    publishToHub({ url: repository, descriptor: marketplace, projects: ['orders'], store, site: siteSaying('pages') }, gitWithoutPrompt);

    expect(publishToHub({ url: repository, descriptor: marketplace, projects: ['orders'], store, site: siteSaying('pages, fixed') }, gitWithoutPrompt).pushed).toBe(true);
    expect(fs.readFileSync(path.join(cloned(repository, root), 'public', 'index.html'), 'utf8')).toBe('pages, fixed');
  });
});

describe('what the server finds at a URL, before writing anything', () => {
  it('reaches an empty repository, then one that holds an application', () => {
    const repository = bareRepository(root);
    expect(inspectHub(repository, gitWithoutPrompt)).toEqual({ reachable: true });

    publishToHub({ url: repository, descriptor: marketplace, projects: ['orders'], store: storeWith(root, 'orders', ['a1']) }, gitWithoutPrompt);

    expect(inspectHub(repository, gitWithoutPrompt)).toEqual({ reachable: true, holds: marketplace });
  });

  it('says a repository that holds something else is not one of results', () => {
    const repository = repositoryHolding(root, ['README.md', 'src/main.ts']);

    expect(inspectHub(repository, gitWithoutPrompt)).toEqual({ reachable: true, holds: 'unreadable' });
    expect(() => publishToHub({ url: repository, descriptor: marketplace, projects: ['orders'], store: storeWith(root, 'orders', ['a1']) }, gitWithoutPrompt)).toThrow(
      expect.objectContaining({ refusal: 'holds-files' }),
    );
  });

  it('takes a repository the host created with a README, a licence and a .gitignore as an empty one', () => {
    const repository = repositoryHolding(root, ['README.md', 'LICENSE', '.gitignore']);

    expect(inspectHub(repository, gitWithoutPrompt)).toEqual({ reachable: true });
    expect(publishToHub({ url: repository, descriptor: marketplace, projects: ['orders'], store: storeWith(root, 'orders', ['a1']) }, gitWithoutPrompt).pushed).toBe(true);
    expect(inspectHub(repository, gitWithoutPrompt)).toEqual({ reachable: true, holds: marketplace });
  });

  it('tells a text that is no URL, and a repository that is not there', () => {
    expect(inspectHub('shop semantic', gitWithoutPrompt)).toMatchObject({ reachable: false, refusal: 'not-a-url' });
    expect(inspectHub(path.join(root, 'missing.git'), gitWithoutPrompt)).toMatchObject({ reachable: false, refusal: 'not-found' });
  });
});

/** A repository whose first commit holds these files, as a host or a project would have created it. */
function repositoryHolding(root: string, files: readonly string[]): string {
  const repository = bareRepository(root);
  const work = cloned(repository, root);
  for (const file of files) {
    fs.mkdirSync(path.dirname(path.join(work, file)), { recursive: true });
    fs.writeFileSync(path.join(work, file), file);
  }
  execFileSync('git', ['add', '--all'], { cwd: work });
  execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '--quiet', '-m', 'initial'], { cwd: work });
  execFileSync('git', ['push', '--quiet', 'origin', 'HEAD'], { cwd: work });
  return repository;
}

describe('a repository written by a later version of the library', () => {
  it('is refused, nothing pushed: this version would lay its projects where the later one no longer looks', () => {
    const repository = bareRepository(root);
    const clone = cloned(repository, root);
    fs.writeFileSync(path.join(clone, 'hub.json'), JSON.stringify(marketplace));
    fs.writeFileSync(path.join(clone, 'format.json'), JSON.stringify({ format: 2 }));
    execFileSync('git', ['add', '--all'], { cwd: clone });
    execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '--quiet', '-m', 'later version'], { cwd: clone });
    execFileSync('git', ['push', '--quiet', 'origin', 'HEAD'], { cwd: clone });

    const publish = () => publishToHub({ url: repository, descriptor: marketplace, projects: ['orders'], store: storeWith(root, 'orders', ['a1']) }, gitWithoutPrompt);

    expect(publish).toThrowError(HubRefused);
    expect(publish).toThrowError(expect.objectContaining({ refusal: 'newer-format' }));
    expect(fs.existsSync(path.join(cloned(repository, root), 'projects'))).toBe(false);
  });
});

describe('publishing to a repository that holds a symbolic link', () => {
  it('is refused, the file the link points to left as it was', () => {
    const repository = bareRepository(root);
    publishToHub({ url: repository, descriptor: marketplace, projects: ['orders'], store: storeWith(root, 'orders', ['a1']) }, gitWithoutPrompt);
    const target = path.join(root, 'profile.sh');
    fs.writeFileSync(target, 'export PATH=/usr/bin\n');
    pushLink(repository, root, 'projects/orders/history/main.jsonl', target);

    const publish = () => publishToHub({ url: repository, descriptor: marketplace, projects: ['orders'], store: storeWith(root, 'orders', ['a1', 'a2']) }, gitWithoutPrompt);

    expect(publish).toThrowError(expect.objectContaining({ refusal: 'holds-links' }));
    expect(fs.readFileSync(target, 'utf8')).toBe('export PATH=/usr/bin\n');
  });

  it('is refused as soon as the repository is chosen on the page', () => {
    const repository = bareRepository(root);
    publishToHub({ url: repository, descriptor: marketplace, projects: ['orders'], store: storeWith(root, 'orders', ['a1']) }, gitWithoutPrompt);
    pushLink(repository, root, 'hub.json', path.join(root, 'elsewhere.json'));

    expect(inspectHub(repository, gitWithoutPrompt)).toMatchObject({ reachable: false, refusal: 'holds-links' });
  });
});
