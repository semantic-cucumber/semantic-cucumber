import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ProjectStore } from '../../history/project-store';
import { storeIsNewer } from '../../history/store-format';
import type { Git } from '../git-runner';
import { occupiedBy, refusalOf } from '../hub-access';
import { hubTakes, readHubDescriptor, writeHubDescriptor, type HubDescriptor } from '../hub-descriptor';
import { HubRefused } from '../hub-refused';
import { headOf } from '../hub-head';
import { writeHubPipeline } from '../ci/pages-pipeline';
import { mergeProject } from '../store-merge';


/** What is published: where, as what, the projects of the store it carries. */
export interface Publication {
  readonly url: string;
  readonly descriptor: HubDescriptor;
  /** The ids in the store of the projects published: the application's services, or the project alone. */
  readonly projects: readonly string[];
  readonly store: ProjectStore;
  /** Writes the repository's pages in a clone; none, the repository gets the data alone. */
  readonly site?: (clone: string) => void;
}

/** What a publication did: nothing when the repository already held it all. */
export interface Published {
  readonly pushed: boolean;
  readonly projects: number;
  /** The commit the repository stands on afterwards, whether this publication pushed it or found it there. */
  readonly commit?: string;
}

/** How many times a push refused because another machine published meanwhile is replayed. */
const ATTEMPTS = 3;

const IDENTITY = ['-c', 'user.name=semantic-cucumber', '-c', 'user.email=semantic-cucumber@localhost'];

/**
 * Publishes a store's projects to their repository: a fresh clone, the projects merged in — the
 * snapshots it lacks, the more recent last runs —, `hub.json`, one commit, a push. A push refused because another
 * machine published meanwhile starts over from a fresh clone: merging is adding, so it never conflicts. Nothing is
 * committed when nothing changed.
 */
export function publishToHub(publication: Publication, git: Git, now: Date = new Date()): Published {
  for (let attempt = 1; ; attempt += 1) {
    const clone = fs.mkdtempSync(path.join(os.tmpdir(), 'semantic-hub-'));
    try {
      const outcome = publishOnce(publication, clone, git, now);
      if (outcome !== 'rejected') return outcome;
      if (attempt === ATTEMPTS) throw new HubRefused('kept-moving', '');
    } finally {
      fs.rmSync(clone, { recursive: true, force: true });
    }
  }
}

function publishOnce({ url, descriptor, projects, store, site }: Publication, clone: string, git: Git, now: Date): Published | 'rejected' {
  const cloned = git(['clone', '--quiet', url, clone]);
  if (!cloned.ok) throw new HubRefused(refusalOf(cloned.stderr), cloned.stderr.trim());
  if (storeIsNewer(clone)) throw new HubRefused('newer-format', '');
  const found = readHubDescriptor(clone);
  const names = store.projects().filter((project) => projects.includes(project.id)).map((project) => project.name);
  if (found !== undefined && !hubTakes(found, descriptor, names)) throw new HubRefused(...occupiedBy(found));
  const hub = new ProjectStore(clone);
  for (const project of projects) mergeProject(store, hub, project);
  writeHubDescriptor(clone, descriptor);
  // Written again at each publication: the same data gives the same pages, so they commit only when the data or
  // the library that renders them changed.
  if (site !== undefined) {
    site(clone);
    writeHubPipeline(clone, url);
  }
  git(['add', '--all'], clone);
  if (git(['status', '--porcelain'], clone).stdout.trim() === '') return { pushed: false, projects: projects.length, ...commitOf(headOf(clone, git)) };
  const message = `semantic-cucumber: ${descriptor.name}, published ${now.toISOString().slice(0, 16).replace('T', ' ')} UTC`;
  const committed = git([...(hasIdentity(clone, git) ? [] : IDENTITY), 'commit', '--quiet', '-m', message], clone);
  if (!committed.ok) throw new HubRefused('commit-failed', committed.stderr.trim());
  const pushed = git(['push', '--quiet', 'origin', 'HEAD'], clone);
  if (!pushed.ok) {
    if (/rejected|fetch first|non-fast-forward/i.test(pushed.stderr)) return 'rejected';
    throw new HubRefused(refusalOf(pushed.stderr), pushed.stderr.trim());
  }
  return { pushed: true, projects: projects.length, ...commitOf(headOf(clone, git)) };
}

function commitOf(commit: string | undefined): { commit?: string } {
  return commit === undefined ? {} : { commit };
}

/** Whether the user's git signs commits with a name of theirs: a machine without one still publishes. */
function hasIdentity(clone: string, git: Git): boolean {
  return git(['config', 'user.email'], clone).stdout.trim() !== '';
}
