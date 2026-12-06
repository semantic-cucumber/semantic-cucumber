import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ProjectStore } from '../../../src/workspace/history/project-store';
import { snapshot } from '../history/history-fixtures';

/** A folder thrown away after the test. */
export function scratch(): string {
  return fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'semantic-hub-test-')));
}

/** An empty repository, as GitLab or GitHub creates one, reached by its path. */
export function bareRepository(root: string, name = 'shop-semantic.git'): string {
  const repository = path.join(root, name);
  execFileSync('git', ['init', '--quiet', '--bare', '--initial-branch=main', repository]);
  return repository;
}

/** A store holding a project, a snapshot of each commit given on `main`, and the last run of `main`. */
export function storeWith(root: string, name: string, commits: readonly string[], application?: string): ProjectStore {
  const store = new ProjectStore(path.join(root, `store-${name}-${commits.join('-')}`));
  store.describe({ id: name, name, ...(application !== undefined ? { application } : {}) });
  commits.forEach((commit, index) => store.history.record(name, snapshot({ at: `2026-10-0${index + 1}T10:00:00.000Z` }, { commit, branch: 'main' })));
  const files = path.join(store.root, 'run-files', name);
  fs.mkdirSync(files, { recursive: true });
  fs.writeFileSync(path.join(files, 'model.json'), JSON.stringify({ project: name, commit: commits.at(-1) }));
  fs.writeFileSync(path.join(files, 'run.json'), '{}');
  store.keepLatest(name, 'main', { model: path.join(files, 'model.json'), run: path.join(files, 'run.json') });
  return store;
}

/** The files a repository holds on its default branch, read from a fresh clone. */
export function cloned(repository: string, root: string): string {
  const clone = path.join(root, `clone-${Math.random().toString(36).slice(2)}`);
  execFileSync('git', ['clone', '--quiet', repository, clone]);
  return clone;
}
