// Symbols shared across copies of the package: the cucumber side may load another one than the driver's.
const REFUSED = Symbol.for('@semantic-cucumber/connection-refused');
const NOT_OBSERVED = Symbol.for('@semantic-cucumber/channel-not-observed');

/**
 * The server's answer that it will not take this client: a scenario goes on without the channel. Any other failure to
 * open, a missing client package or a wrong transport, is a setup to fix and still fails the scenario.
 */
export function connectionRefused(message: string): Error {
  return marked(new Error(message), REFUSED);
}

export function isConnectionRefused(error: unknown): boolean {
  return isMarked(error, REFUSED);
}

/** The error every read of a channel the scenario could not open fails on: the cause, and what it means for the checks. */
export function channelNotObserved(cause: Error): Error {
  return marked(
    new Error(
      `${cause.message} Nothing pushed in this scenario can be checked, and nothing can be sent on the channel. ` +
        'The library opens it before the first step of the scenario, so a stub that a Given sets up comes too late for it.',
    ),
    NOT_OBSERVED,
  );
}

export function isChannelNotObserved(error: unknown): boolean {
  return isMarked(error, NOT_OBSERVED);
}

function marked(error: Error, mark: symbol): Error {
  Object.defineProperty(error, mark, { value: true });
  return error;
}

function isMarked(error: unknown, mark: symbol): boolean {
  return error instanceof Error && (error as unknown as Record<symbol, unknown>)[mark] === true;
}
