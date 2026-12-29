import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ProjectStore } from '../history/project-store';
import { gatherStores, storesUnder } from './collected-stores';
import { storeIsNewer } from '../history/store-format';
import { HubRefused } from './hub-refused';
import type { Git } from './git-runner';
import { readHubDescriptor, type HubDescriptor } from './hub-descriptor';
import { publishToHub, type Published } from './publication/hub-publication';

/**
 * Set in the project's CI variables, a token of the results repository (`write_repository`) that pushes when the
 * project's job token may not.
 */
export const HUB_TOKEN_VARIABLE = 'SEMANTIC_CUCUMBER_HUB_TOKEN';

/**
 * Where the project's job pushes: the results repository on the job's GitLab, with the token set for it, or else the
 * job's own token, which the repository lets in through its allowlist; on GitHub, only with the token set for it —
 * a workflow's own token reaches no other repository. None outside GitLab's CI and GitHub Actions.
 */
export function pushingUrl(env: NodeJS.ProcessEnv, repository: string): string | undefined {
  const token = env[HUB_TOKEN_VARIABLE];
  if (env.GITHUB_ACTIONS === 'true') return token ? hostedUrl(env.GITHUB_SERVER_URL ?? 'https://github.com', `x-access-token:${token}`, repository) : undefined;
  if (!env.CI_SERVER_URL) return undefined;
  const credentials = token ? `oauth2:${token}` : env.CI_JOB_TOKEN ? `gitlab-ci-token:${env.CI_JOB_TOKEN}` : undefined;
  return credentials === undefined ? undefined : hostedUrl(env.CI_SERVER_URL, credentials, repository);
}

/** Why the job has nowhere to push: in GitHub Actions, the token the team has not set yet. */
export function missingPushing(env: NodeJS.ProcessEnv): 'token' | 'ci' {
  return env.GITHUB_ACTIONS === 'true' ? 'token' : 'ci';
}

/** A repository of one project bears the name the project has now. */
function namedAsNow(descriptor: HubDescriptor, store: ProjectStore): HubDescriptor {
  if (descriptor.kind === 'application') return descriptor;
  return { ...descriptor, name: store.projects().find((project) => project.id === descriptor.id)?.name ?? descriptor.name };
}

function hostedUrl(serverUrl: string, credentials: string, repository: string): string {
  const server = new URL(serverUrl);
  return `${server.protocol}//${credentials}@${server.host}/${repository.replace(/^\/+|\.git$/g, '')}.git`;
}

/** Where the collection reads and writes: the stores found, a checkout of the results repository, its address. */
export interface Collection {
  readonly folders: readonly string[];
  readonly repository: string;
  readonly url: string;
  /** Writes the repository's pages, as the machine's publication does. */
  readonly site?: (clone: string, descriptor: HubDescriptor) => void;
}

export type Collected =
  | { readonly outcome: 'not-a-hub' }
  | { readonly outcome: 'nothing'; readonly name: string; readonly foreign: readonly string[]; readonly leftOut: readonly string[] }
  | ({ readonly outcome: 'published'; readonly name: string; readonly stores: number; readonly foreign: readonly string[]; readonly leftOut: readonly string[] } & Published);

/**
 * Publishes what CI jobs left: their stores merged, the projects the repository is not for turned away,
 * then the same publication as a machine's — fresh clone, additive merge, pages, push replayed when another pipeline
 * pushed meanwhile.
 */
export function collectIntoHub(collection: Collection, git: Git, now: Date = new Date()): Collected {
  if (storeIsNewer(collection.repository)) throw new HubRefused('newer-format', '');
  const held = readHubDescriptor(collection.repository);
  if (held === undefined || held === 'unreadable') return { outcome: 'not-a-hub' };
  const roots = collection.folders.flatMap(storesUnder);
  const gathered = fs.mkdtempSync(path.join(os.tmpdir(), 'semantic-collect-'));
  try {
    const store = new ProjectStore(gathered);
    const { projects, foreign, leftOut } = gatherStores(roots, held, store, new ProjectStore(collection.repository));
    if (projects.length === 0) return { outcome: 'nothing', name: held.name, foreign, leftOut };
    const descriptor = namedAsNow(held, store);
    const { site } = collection;
    const published = publishToHub(
      {
        url: collection.url,
        descriptor,
        projects,
        store,
        unattended: true,
        ...(site !== undefined ? { site: (clone: string) => site(clone, descriptor) } : {}),
      },
      git,
      now,
    );
    return { outcome: 'published', name: descriptor.name, stores: roots.length, foreign, ...published, leftOut: [...new Set([...leftOut, ...(published.leftOut ?? [])])] };
  } finally {
    fs.rmSync(gathered, { recursive: true, force: true });
  }
}
