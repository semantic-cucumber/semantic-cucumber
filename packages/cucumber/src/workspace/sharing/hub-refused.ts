import type { HubRefusal } from './hub-access';

/** Why nothing went to or came from a repository: it holds something else, or git could not reach it. */
export class HubRefused extends Error {
  constructor(
    readonly refusal: HubRefusal,
    readonly said: string,
  ) {
    super(said === '' ? refusal : `${refusal}: ${said}`);
  }
}
