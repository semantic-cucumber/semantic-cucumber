import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Git } from './git-runner';
import { readHubDescriptor, type HubDescriptor } from './hub-descriptor';

/** Why a repository cannot be used, as the page says it: each tells the user something different to do. */
export type HubAccessRefusal = 'not-a-url' | 'denied' | 'not-found' | 'unreachable';

/**
 * Every reason nothing is written: git's, a repository that already holds another owner's results or other files, a
 * commit git could not make here (a hook, a signature, no identity), or a repository other machines kept pushing to.
 */
export type HubRefusal = HubAccessRefusal | 'holds-another' | 'holds-files' | 'commit-failed' | 'kept-moving' | 'newer-format';

/** Why an occupied repository is refused, with what it holds when that is someone's results. */
export function occupiedBy(found: HubDescriptor | 'unreadable'): readonly [HubRefusal, string] {
  return found === 'unreadable' ? ['holds-files', ''] : ['holds-another', `${found.kind} ${found.name}`];
}

/** What the server found at a URL, without writing anything there. */
export type HubAccess =
  | { readonly reachable: true; readonly holds?: HubDescriptor | 'unreadable' }
  | { readonly reachable: false; readonly refusal: HubAccessRefusal; readonly said: string };

const GIT_URL = /^(?:git@[^:\s]+:\S+|(?:ssh|https?|file):\/\/\S+|\/\S+)$/;

/**
 * Whether the machine reaches the repository, with the user's own keys, and what it already holds: an
 * empty repository, or the `hub.json` of what it carries. Only reads: `ls-remote`, then a shallow clone thrown away.
 */
export function inspectHub(url: string, git: Git): HubAccess {
  if (!GIT_URL.test(url.trim())) return { reachable: false, refusal: 'not-a-url', said: '' };
  const listed = git(['ls-remote', '--heads', url]);
  if (!listed.ok) return { reachable: false, refusal: refusalOf(listed.stderr), said: lastLine(listed.stderr) };
  if (listed.stdout.trim() === '') return { reachable: true };
  const clone = fs.mkdtempSync(path.join(os.tmpdir(), 'semantic-hub-'));
  try {
    const cloned = git(['clone', '--depth', '1', '--quiet', url, clone]);
    if (!cloned.ok) return { reachable: false, refusal: refusalOf(cloned.stderr), said: lastLine(cloned.stderr) };
    const holds = readHubDescriptor(clone);
    return holds === undefined ? { reachable: true } : { reachable: true, holds };
  } finally {
    fs.rmSync(clone, { recursive: true, force: true });
  }
}

/** What git's words mean for the user: a password it could not ask, a repository it could not find, a host it could not reach. */
export function refusalOf(stderr: string): HubAccessRefusal {
  if (/could not resolve host|connection timed out|network is unreachable|connection refused|operation timed out/i.test(stderr)) return 'unreachable';
  if (/terminal prompts disabled|could not read username|could not read password|permission denied|authentication failed|publickey|host key verification failed/i.test(stderr)) return 'denied';
  return 'not-found';
}

function lastLine(text: string): string {
  return text.trim().split('\n').filter((line) => line.trim() !== '').at(-1) ?? '';
}
