import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ProjectStore } from '../history/project-store';
import { storeIsNewer } from '../history/store-format';
import type { Git } from './git-runner';
import { occupiedBy, refusalOf } from './hub-access';
import { headOf } from './hub-head';
import { hubTakes, readHubDescriptor } from './hub-descriptor';
import { HubRefused } from './hub-refused';
import type { HubTarget } from './hub-target';
import { mergeProject } from './store-merge';

/** What a fetch brought: the snapshots the store lacked, over the projects the repository holds, as of its commit. */
export interface Fetched {
  readonly added: number;
  readonly projects: number;
  readonly commit?: string;
}

/**
 * Brings a repository's results into the machine's store: a fresh clone, every project it holds merged in
 * — services this machine never cloned included, which its pages then show to read. Adding only: what the machine
 * ran stays, and what it already has is not doubled. Only on demand; the server never fetches of itself.
 */
export function fetchFromHub(target: HubTarget, store: ProjectStore, git: Git): Fetched {
  const clone = fs.mkdtempSync(path.join(os.tmpdir(), 'semantic-hub-'));
  try {
    const cloned = git(['clone', '--depth', '1', '--quiet', target.url, clone]);
    if (!cloned.ok) throw new HubRefused(refusalOf(cloned.stderr), cloned.stderr.trim());
    if (storeIsNewer(clone)) throw new HubRefused('newer-format', '');
    const found = readHubDescriptor(clone);
    const commit = headOf(clone, git);
    const at = commit === undefined ? {} : { commit };
    if (found === undefined) return { added: 0, projects: 0, ...at };
    const names = store.projects().filter((project) => target.projects.includes(project.id)).map((project) => project.name);
    if (!hubTakes(found, target.descriptor, names)) throw new HubRefused(...occupiedBy(found));
    const hub = new ProjectStore(clone);
    const projects = hub.projects();
    const added = projects.reduce((sum, project) => sum + mergeProject(hub, store, project.id), 0);
    return { added, projects: projects.length, ...at };
  } finally {
    fs.rmSync(clone, { recursive: true, force: true });
  }
}
