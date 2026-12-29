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
  store.keepLatest(name, 'main', { model: path.join(files, 'model.json'), at: new Date(`2026-10-0${commits.length}T10:00:00.000Z`) });
  return store;
}

/** The files a repository holds on its default branch, read from a fresh clone. */
export function cloned(repository: string, root: string): string {
  const clone = path.join(root, `clone-${Math.random().toString(36).slice(2)}`);
  execFileSync('git', ['clone', '--quiet', repository, clone], { stdio: 'pipe' });
  return clone;
}

export function pushFile(repository: string, root: string, name: string, content: string): void {
  pushChange(repository, root, `add ${name}`, (clone) => fs.writeFileSync(path.join(clone, name), content));
}

export function pushFolder(repository: string, root: string, folder: string): void {
  pushChange(repository, root, `add ${path.basename(folder)}`, (clone) => fs.cpSync(folder, clone, { recursive: true }));
}

function pushChange(repository: string, root: string, message: string, change: (clone: string) => void): void {
  const clone = cloned(repository, root);
  change(clone);
  execFileSync('git', ['add', '--all'], { cwd: clone });
  execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '--quiet', '-m', message], { cwd: clone });
  execFileSync('git', ['push', '--quiet', 'origin', 'HEAD'], { cwd: clone });
}

/**
 * Pushes to a repository a symbolic link at `link`, pointing to `target`: recorded straight in git's index, so it
 * needs no right to create links on this machine.
 */
export function pushLink(repository: string, root: string, link: string, target: string): void {
  const clone = cloned(repository, root);
  const blob = execFileSync('git', ['hash-object', '-w', '--stdin'], { cwd: clone, input: target }).toString().trim();
  execFileSync('git', ['update-index', '--add', '--cacheinfo', `120000,${blob},${link}`], { cwd: clone });
  execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '--quiet', '-m', 'a link'], { cwd: clone });
  execFileSync('git', ['push', '--quiet', 'origin', 'HEAD'], { cwd: clone });
}

export function refusingPushes(repository: string, words: string): void {
  const hook = path.join(repository, 'hooks', 'pre-receive');
  fs.writeFileSync(hook, `#!/bin/sh\necho "${words}" >&2\nexit 1\n`);
  fs.chmodSync(hook, 0o755);
}
