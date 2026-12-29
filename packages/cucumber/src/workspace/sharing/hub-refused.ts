import { withoutCredentials } from '../../support/text/without-credentials';

/** Why a repository cannot be used, as the page says it: each tells the user something different to do. */
export type HubAccessRefusal = 'not-a-url' | 'denied' | 'not-found' | 'unreachable' | 'holds-links' | 'newer-format';

/**
 * Every reason nothing is written: git's, a repository that already holds another owner's results or other files, a
 * commit git could not make here (a hook, a signature, no identity), a push its server turned away for good (a
 * protected branch, a team's hook), a repository other machines kept pushing to, or an application whose name cannot
 * name the folder of its pages, a project whose file does not give its id, or
 * two projects at different addresses under one id.
 */
export type HubRefusal =
  | HubAccessRefusal
  | 'holds-another'
  | 'holds-files'
  | 'commit-failed'
  | 'push-refused'
  | 'protected-branch'
  | 'kept-moving'
  | 'newer-job-store'
  | 'unusable-name'
  | 'unknown-identity'
  | 'other-address';

// A refusal's kind tells where its `said` comes from: these carry git's words, the others the library's or nothing.
const SAID_BY_GIT: ReadonlySet<HubRefusal> = new Set(['denied', 'not-found', 'unreachable', 'commit-failed', 'push-refused', 'protected-branch']);

/** How GitLab and GitHub say a branch is protected. */
export const PROTECTED_BRANCH: readonly RegExp[] = [/You are not allowed to push code/i, /protected branch hook declined/i];

/** Why nothing went to or came from a repository: it holds something else, or git could not reach it. */
export class HubRefused extends Error {
  constructor(
    readonly refusal: HubRefusal,
    readonly said: string,
  ) {
    super(said === '' ? refusal : `${refusal}: ${said}`);
  }
}

/** What git's words mean for the user: a password it could not ask, a repository it could not find, a host it could not reach. */
export function refusalOf(stderr: string): HubAccessRefusal {
  if (/could not resolve host|connection timed out|network is unreachable|connection refused|operation timed out/i.test(stderr)) return 'unreachable';
  if (/terminal prompts disabled|could not read username|could not read password|permission denied|authentication failed|publickey|host key verification failed/i.test(stderr)) return 'denied';
  return 'not-found';
}

/**
 * Another machine pushed first, which a fresh clone settles: git says so (fetch first, non-fast-forward), or the server
 * whose ref moved under two pushes at once (cannot lock ref). Any other `[remote rejected]` is the server's own rule,
 * which no retry changes.
 */
export function pushFailureOf(stderr: string): 'race' | HubRefusal {
  if (/fetch first|non-fast-forward|cannot lock ref|failed to update ref|incorrect old value/i.test(stderr)) return 'race';
  if (/\[remote rejected\]/i.test(stderr)) return PROTECTED_BRANCH.some((words) => words.test(stderr)) ? 'protected-branch' : 'push-refused';
  return refusalOf(stderr);
}

export function gitTextOf(refusal: HubRefusal, said: string): string | undefined {
  return SAID_BY_GIT.has(refusal) && said !== '' ? withoutCredentials(said) : undefined;
}
