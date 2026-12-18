/** Why a repository cannot be used, as the page says it: each tells the user something different to do. */
export type HubAccessRefusal = 'not-a-url' | 'denied' | 'not-found' | 'unreachable' | 'holds-links';

/**
 * Every reason nothing is written: git's, a repository that already holds another owner's results or other files, a
 * commit git could not make here (a hook, a signature, no identity), or a repository other machines kept pushing to.
 */
export type HubRefusal = HubAccessRefusal | 'holds-another' | 'holds-files' | 'commit-failed' | 'kept-moving' | 'newer-format';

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
