import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ProjectStore } from '../history/project-store';
import { gatherStores, storesUnder } from './collected-stores';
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
  | { readonly outcome: 'nothing'; readonly name: string; readonly foreign: readonly string[] }
  | ({ readonly outcome: 'published'; readonly name: string; readonly stores: number; readonly foreign: readonly string[] } & Published);

/**
 * Publishes what CI jobs left: their stores merged, the projects the repository is not for turned away,
 * then the same publication as a machine's — fresh clone, additive merge, pages, push replayed when another pipeline
 * pushed meanwhile.
 */
export function collectIntoHub(collection: Collection, git: Git, now: Date = new Date()): Collected {
  const descriptor = readHubDescriptor(collection.repository);
  if (descriptor === undefined || descriptor === 'unreadable') return { outcome: 'not-a-hub' };
  const roots = collection.folders.flatMap(storesUnder);
  const gathered = fs.mkdtempSync(path.join(os.tmpdir(), 'semantic-collect-'));
  try {
    const store = new ProjectStore(gathered);
    const { projects, foreign } = gatherStores(roots, descriptor, store);
    if (projects.length === 0) return { outcome: 'nothing', name: descriptor.name, foreign };
    const { site } = collection;
    const published = publishToHub(
      {
        url: collection.url,
        descriptor,
        projects,
        store,
        ...(site !== undefined ? { site: (clone: string) => site(clone, descriptor) } : {}),
      },
      git,
      now,
    );
    return { outcome: 'published', name: descriptor.name, stores: roots.length, foreign, ...published };
  } finally {
    fs.rmSync(gathered, { recursive: true, force: true });
  }
}
