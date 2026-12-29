import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { UseCaseCases, ProjectSnapshot } from '../../../../src/workspace/history/trends/project-snapshot';
import { ProjectStore } from '../../../../src/workspace/history/project-store';
import { gitWithoutPrompt } from '../../../../src/workspace/sharing/git-runner';
import { publishToHub } from '../../../../src/workspace/sharing/publication/hub-publication';
import { casesNews, readCasesNews } from '../../../../src/workspace/sharing/publication/hub-news';
import { snapshot } from '../../history/history-fixtures';
import { bareRepository, pushFile, pushLink, scratch } from '../hub-fixtures';

let root: string;

beforeEach(() => {
  root = scratch();
});

afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true });
});

const release = (covered: string[]): UseCaseCases => ({ name: 'Release the stock', domain: 'stock', expected: ['nominal', 'forbidden', 'notFound'], covered });
const cancel = (covered: string[]): UseCaseCases => ({ name: 'Cancel an order', domain: 'ordering', expected: ['nominal', 'forbidden'], covered });

function measured(at: string, commit: string, actions: UseCaseCases[], measuredBy: ProjectSnapshot['measuredBy'] = { kind: 'ci', id: 'ti:inventory' }): ProjectSnapshot {
  const covered = actions.reduce((sum, action) => sum + action.covered.length, 0);
  const total = actions.reduce((sum, action) => sum + action.expected.length, 0);
  return snapshot({ at, measuredBy, useCases: actions, measures: { scenarios: covered, semanticPercent: 100, cases: { covered, total } } }, { commit });
}

function storeOf(name: string, snapshots: readonly ProjectSnapshot[]): ProjectStore {
  const store = new ProjectStore(path.join(root, name));
  store.describe({ id: 'inventory', name: 'demo-shop-inventory' });
  snapshots.forEach((taken) => store.history.record('inventory', taken));
  return store;
}

const fetchedBefore = measured('2026-10-08T19:29:00.000Z', 'b09d898', [cancel(['nominal', 'forbidden'])]);
const publishedSince = measured('2026-10-08T19:58:00.000Z', 'a0c909f', [cancel(['nominal']), release(['nominal', 'forbidden'])]);

describe('the cases a repository brings beyond what this machine holds of it', () => {
  it('tells, by project, the cases gained and lost since the last snapshot this machine fetched', () => {
    const news = casesNews(storeOf('hub', [fetchedBefore, publishedSince]), storeOf('machine', [fetchedBefore]));

    expect(news).toEqual([
      {
        project: 'demo-shop-inventory',
        gained: [{ action: 'Release the stock', cases: ['nominal', 'forbidden'] }],
        lost: [{ action: 'Cancel an order', cases: ['forbidden'] }],
      },
    ]);
  });

  it("compares with the repository's own line, not with what this machine ran since", () => {
    const ranHere = measured('2026-10-08T19:50:00.000Z', 'local', [cancel(['nominal', 'forbidden']), release(['nominal'])], { kind: 'local', id: 'laptop' });

    const [news] = casesNews(storeOf('hub', [fetchedBefore, publishedSince]), storeOf('machine', [fetchedBefore, ranHere]));

    expect(news?.gained).toEqual([{ action: 'Release the stock', cases: ['nominal', 'forbidden'] }]);
  });

  it('says nothing of a project this machine already holds up to date, nor of one it never fetched', () => {
    expect(casesNews(storeOf('hub', [fetchedBefore, publishedSince]), storeOf('machine', [fetchedBefore, publishedSince]))).toEqual([]);
    expect(casesNews(storeOf('hub', [fetchedBefore, publishedSince]), storeOf('machine', []))).toEqual([]);
  });

  it('says nothing when the new snapshot moved no case', () => {
    const rerun = measured('2026-10-08T20:30:00.000Z', 'c1', [cancel(['nominal', 'forbidden'])]);

    expect(casesNews(storeOf('hub', [fetchedBefore, rerun]), storeOf('machine', [fetchedBefore]))).toEqual([]);
  });

  // A stack that plays part of the suite would read as cases lost by the whole of it.
  it('compares each stack with itself, never one stack with another', () => {
    const mysqlBefore = { ...measured('2026-10-08T19:29:00.000Z', 'b09d898', [cancel(['nominal', 'forbidden'])]), played: { stack: 'mysql + kafka' } };
    const postgresSince = { ...measured('2026-10-08T19:58:00.000Z', 'a0c909f', [cancel(['nominal'])]), played: { stack: 'postgres + rabbit', tags: '@migrated' } };

    expect(casesNews(storeOf('hub', [mysqlBefore, postgresSince]), storeOf('machine', [mysqlBefore]))).toEqual([]);
  });
});

describe('the news of a repository that holds a symbolic link', () => {
  it('is none: nothing is read through the link', () => {
    const repository = bareRepository(root);
    const machine = storeOf('machine', [fetchedBefore]);
    publishToHub({ url: repository, descriptor: { kind: 'project', name: 'demo-shop-inventory', id: 'inventory' }, projects: ['inventory'], store: storeOf('other', [fetchedBefore, publishedSince]) }, gitWithoutPrompt);
    expect(readCasesNews(repository, machine, gitWithoutPrompt)).not.toBeUndefined();
    pushLink(repository, root, 'projects/inventory/history/main.jsonl', path.join(root, 'elsewhere.jsonl'));

    expect(readCasesNews(repository, machine, gitWithoutPrompt)).toBeUndefined();
  });
});

describe('the news of a repository a later version of the library wrote', () => {
  it('is none: its layout may no longer be the one this version reads', () => {
    const repository = bareRepository(root);
    const machine = storeOf('machine', [fetchedBefore]);
    publishToHub({ url: repository, descriptor: { kind: 'project', name: 'demo-shop-inventory', id: 'inventory' }, projects: ['inventory'], store: storeOf('other', [fetchedBefore, publishedSince]) }, gitWithoutPrompt);
    expect(readCasesNews(repository, machine, gitWithoutPrompt)).not.toBeUndefined();
    pushFile(repository, root, 'format.json', JSON.stringify({ format: 99 }));

    expect(readCasesNews(repository, machine, gitWithoutPrompt)).toBeUndefined();
  });
});
