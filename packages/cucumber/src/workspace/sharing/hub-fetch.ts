import { ProjectStore } from '../history/project-store';
import { storeIsNewer } from '../history/store-format';
import type { Git } from './git-runner';
import { occupiedBy } from './hub-access';
import { withFreshClone } from './hub-clone';
import { headOf } from './hub-head';
import { hubTakes, readHubDescriptor } from './hub-descriptor';
import { HubRefused } from './hub-refused';
import type { HubTarget } from './hub-target';
import { repositoryPublishesPages } from './publication/repository-pages';
import { mergeProject, refuseAnotherAddress } from './store-merge';

/** What a fetch brought: the snapshots the store lacked, over the projects the repository holds, as of its commit. */
export interface Fetched {
  readonly added: number;
  readonly projects: number;
  readonly commit?: string;
  readonly publishesPages?: boolean;
}

/**
 * Brings a repository's results into the machine's store: a fresh clone, every project it holds merged in
 * — services this machine never cloned included, which its pages then show to read. Adding only: what the machine
 * ran stays, and what it already has is not doubled. Only on demand; the server never fetches of itself.
 */
export function fetchFromHub(target: HubTarget, store: ProjectStore, git: Git): Fetched {
  const cloned = withFreshClone(target.url, git, 'last-commit', (clone) => mergeClone(clone, target, store, git));
  if ('refusal' in cloned) throw new HubRefused(cloned.refusal, cloned.said);
  return cloned.result;
}

function mergeClone(clone: string, target: HubTarget, store: ProjectStore, git: Git): Fetched {
  if (storeIsNewer(clone)) throw new HubRefused('newer-format', '');
  const found = readHubDescriptor(clone);
  const commit = headOf(clone, git);
  const at = commit === undefined ? {} : { commit };
  if (found === undefined) return { added: 0, projects: 0, ...at };
  if (!hubTakes(found, target.descriptor, target.projects)) throw new HubRefused(...occupiedBy(found));
  const hub = new ProjectStore(clone);
  const projects = hub.projects();
  refuseAnotherAddress(hub, store, projects.map(({ id }) => id));
  const added = projects.reduce((sum, project) => sum + mergeProject(hub, store, project.id), 0);
  return { added, projects: projects.length, ...at, publishesPages: repositoryPublishesPages(clone, target.url) };
}
